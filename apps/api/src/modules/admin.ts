import {
  Body,
  Controller,
  Get,
  Module,
  Param,
  Patch,
  Post,
  Query,
  Req,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import * as argon2 from "argon2";
import { Database } from "../common/database";
import {
  AuthRequest,
  Require,
  Public,
  roles,
  permissions,
  clinicalStaffRoles,
  inputRoles,
  can,
} from "../common/security";
import { id, paging, parse, text } from "../common/validation";
import { notifyWork } from "../common/work-notifications";
import {
  accountLoginKey,
  legacyLoginKey,
  networkLoginKey,
} from "../common/login-limits";
import { localDayStart } from "../common/references";
import { RecordsModule, RecordsService } from "./records";
const userSelect = {
  id: true,
  username: true,
  name: true,
  role: true,
  organizationId: true,
  categories: true,
  active: true,
};
@ApiTags("Pengguna dan audit")
@Controller()
export class AdminController {
  constructor(
    private db: Database,
    private records: RecordsService,
  ) {}
  @Public() @Get("health") async health() {
    await this.db.$queryRaw`SELECT 1`;
    return { status: "ok" };
  }
  @Get("staff") staff(@Req() r: AuthRequest) {
    return this.db.user.findMany({
      where: {
        organizationId: r.actor.organizationId,
        active: true,
        role: { in: [...clinicalStaffRoles] },
      },
      select: { id: true, name: true, role: true, categories: true },
    });
  }
  @Require("users.manage") @Get("users") async users(@Req() r: AuthRequest) {
    const users = await this.db.user.findMany({
      where: { organizationId: r.actor.organizationId },
      select: userSelect,
    });
    const keys = users.flatMap((u) => [
      accountLoginKey(u.username),
      legacyLoginKey(r.ip, u.username),
    ]);
    const attempts = await this.db.loginAttempt.findMany({
      where: { key: { in: keys }, blockedUntil: { gt: new Date() } },
    });
    return users.map((u) => ({
      ...u,
      loginBlockedUntil:
        attempts
          .filter((a) =>
            [
              accountLoginKey(u.username),
              legacyLoginKey(r.ip, u.username),
            ].includes(a.key),
          )
          .sort(
            (a, b) => b.blockedUntil!.getTime() - a.blockedUntil!.getTime(),
          )[0]?.blockedUntil ?? null,
    }));
  }
  @Require("users.manage") @Post("users/:id/unlock-login") async unlock(
    @Req() req: AuthRequest,
    @Param("id") userId: string,
    @Body() input: unknown,
  ) {
    const v = parse(
      z.strictObject({
        reason: text,
        resetCurrentNetwork: z.boolean().default(false),
      }),
      input,
    );
    const user = await this.db.user.findFirst({
      where: {
        id: parse(id, userId),
        organizationId: req.actor.organizationId,
      },
      select: { username: true },
    });
    if (!user) throw new NotFoundException();
    return this.db.$transaction(async (tx) => {
      const keys = [
        accountLoginKey(user.username),
        legacyLoginKey(req.ip, user.username),
        ...(v.resetCurrentNetwork ? [networkLoginKey(req.ip)] : []),
      ];
      const removed = await tx.loginAttempt.deleteMany({
        where: { key: { in: keys } },
      });
      await tx.auditEvent.create({
        data: {
          userId: req.actor.id,
          organizationId: req.actor.organizationId,
          resourceId: userId,
          action: "LOGIN_UNLOCKED",
          details: {
            reason: v.reason,
            resetCurrentNetwork: v.resetCurrentNetwork,
          },
        },
      });
      return { message: "Pembatasan login dibuka", cleared: removed.count };
    });
  }
  @Get("roles") roleList() {
    return roles.map((role) => ({ role, permissions: permissions[role] }));
  }
  @Require("record.assign") @Post("assignments/search") async assignments(
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    const v = parse(paging, body);
    const where = {
      organizationId: req.actor.organizationId,
      status: "draft",
      ...(v.q
        ? { number: { contains: v.q, mode: "insensitive" as const } }
        : {}),
    };
    const [items, total] = await this.db.$transaction([
      this.db.examinationRecord.findMany({
        where,
        skip: (v.page - 1) * v.limit,
        take: v.limit,
        orderBy: [{ examinedAt: "desc" }, { id: "desc" }],
        select: {
          id: true,
          number: true,
          revision: true,
          status: true,
          examinedAt: true,
          assignedToId: true,
          assignedTo: { select: { id: true, name: true } },
          ...(can(req.actor, "patient.read")
            ? { patient: { select: { name: true, number: true } } }
            : {}),
        },
      }),
      this.db.examinationRecord.count({ where }),
    ]);
    return { items, total, page: v.page, limit: v.limit };
  }
  @Require("record.assign") @Patch("records/:id/assignment") async assign(
    @Req() req: AuthRequest,
    @Param("id") recordId: string,
    @Body() input: unknown,
  ) {
    const v = parse(
      z.strictObject({
        revision: z.number().int().min(0),
        assignedToId: id,
        reason: text,
      }),
      input,
    );
    return this.db.$transaction(async (tx) => {
      const record = await tx.examinationRecord.findFirst({
        where: {
          id: parse(id, recordId),
          organizationId: req.actor.organizationId,
        },
      });
      if (!record) throw new NotFoundException();
      if (
        record.status !== "draft" ||
        record.finalizedAt ||
        record.revision !== v.revision
      )
        throw new ConflictException(
          "Penugasan hanya dapat diubah pada draf versi terbaru",
        );
      if (record.assignedToId === v.assignedToId)
        throw new BadRequestException(
          "Petugas baru sama dengan petugas saat ini",
        );
      const target = await tx.user.findFirst({
        where: {
          id: v.assignedToId,
          organizationId: req.actor.organizationId,
          active: true,
          role: { in: [...inputRoles] },
        },
      });
      if (!target)
        throw new BadRequestException(
          "Pilih perawat atau operator aktif dalam fasilitas Anda",
        );
      const changed = await tx.examinationRecord.updateMany({
        where: { id: record.id, revision: v.revision, status: "draft" },
        data: { assignedToId: target.id, revision: { increment: 1 } },
      });
      if (!changed.count)
        throw new ConflictException("Data berubah secara bersamaan");
      await tx.auditEvent.create({
        data: {
          userId: req.actor.id,
          organizationId: req.actor.organizationId,
          resourceId: record.id,
          action: "ASSIGNMENT_CHANGED",
          details: {
            previousAssigneeId: record.assignedToId,
            assigneeId: target.id,
            reason: v.reason,
          },
        },
      });
      await notifyWork(
        tx,
        { ...record, assignedToId: target.id, revision: record.revision + 1 },
        "assigned",
      );
      return { message: "Penugasan diubah", revision: record.revision + 1 };
    });
  }
  @Require("users.manage") @Post("users") async create(
    @Req() r: AuthRequest,
    @Body() b: unknown,
  ) {
    const v = parse(
      z.strictObject({
        username: text,
        name: text,
        password: z.string().min(12).max(200),
        role: z.enum(roles).default("admin"),
        categories: z.array(id).max(100).default([]),
      }),
      b,
    );
    const { password, ...data } = v;
    return this.db.user.create({
      data: {
        ...data,
        passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
        organizationId: r.actor.organizationId,
      },
      select: userSelect,
    });
  }
  @Require("users.manage") @Patch("users/:id") async update(
    @Req() r: AuthRequest,
    @Param("id") userId: string,
    @Body() b: unknown,
  ) {
    const v = parse(
      z.strictObject({
        active: z.boolean(),
        role: z.enum(roles).default("admin"),
        categories: z.array(id).max(100).default([]),
        password: z.string().min(12).max(200).optional(),
      }),
      b,
    );
    if (
      userId === r.actor.id &&
      (!v.active || !permissions[v.role].includes("users.manage"))
    )
      throw new BadRequestException(
        "Tidak dapat menghilangkan akses administrator sendiri",
      );
    await this.db.user.findFirstOrThrow({
      where: { id: parse(id, userId), organizationId: r.actor.organizationId },
    });
    const { password, ...data } = v;
    return this.db.$transaction(async (tx) => {
      await tx.session.deleteMany({
        where: {
          userId,
          ...(userId === r.actor.id ? { id: { not: r.sessionId } } : {}),
        },
      });
      return tx.user.update({
        where: { id: userId },
        data: {
          ...data,
          ...(password ? { passwordHash: await argon2.hash(password) } : {}),
        },
        select: userSelect,
      });
    });
  }
  @Require("audit.read") @Get("audit") async audit(
    @Req() r: AuthRequest,
    @Query() input: unknown,
  ) {
    const v = parse(
      paging.extend({
        action: z.string().max(200).optional(),
        userId: id.optional(),
        resourceId: id.optional(),
        from: z.iso.date().optional(),
        to: z.iso.date().optional(),
      }),
      input,
    );
    if (v.from && v.to && v.from > v.to)
      throw new BadRequestException("Tanggal awal melebihi tanggal akhir");
    const where = {
      organizationId: r.actor.organizationId,
      ...(v.action
        ? { action: { contains: v.action, mode: "insensitive" as const } }
        : {}),
      ...(v.userId ? { userId: v.userId } : {}),
      ...(v.resourceId ? { resourceId: v.resourceId } : {}),
      ...(v.from || v.to
        ? {
            createdAt: {
              ...(v.from
                ? { gte: localDayStart(v.from, process.env.FACILITY_TIMEZONE) }
                : {}),
              ...(v.to
                ? {
                    lt: localDayStart(
                      new Date(Date.parse(v.to) + 86400000)
                        .toISOString()
                        .slice(0, 10),
                      process.env.FACILITY_TIMEZONE,
                    ),
                  }
                : {}),
            },
          }
        : {}),
    };
    const [items, total] = await this.db.$transaction([
      this.db.auditEvent.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (v.page - 1) * v.limit,
        take: v.limit,
      }),
      this.db.auditEvent.count({ where }),
    ]);
    return { items, total, page: v.page, limit: v.limit };
  }
  @Get("summary") async summary(@Req() r: AuthRequest) {
    const where = { organizationId: r.actor.organizationId };
    return {
      patients: await this.db.patient.count({ where }),
      draft: await this.db.examinationRecord.count({
        where: { ...where, status: "draft" },
      }),
      pending: await this.db.examinationRecord.count({
        where: { ...where, status: "pending_review" },
      }),
      final: await this.db.examinationRecord.count({
        where: { ...where, status: { in: ["final", "amended"] } },
      }),
    };
  }
}
@Module({ imports: [RecordsModule], controllers: [AdminController] })
export class AdminModule {}
