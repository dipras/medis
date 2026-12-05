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
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { Database } from "../common/database";
import { refreshReferenceSnapshot } from "../common/references";
import { Actor, AuthRequest, Require } from "../common/security";
import { id, paging, parse, patientSchema } from "../common/validation";
@Injectable()
export class PatientsService {
  constructor(private db: Database) {}
  async get(a: Actor, patientId: string) {
    const p = await this.db.patient.findFirst({
      where: { id: parse(id, patientId), organizationId: a.organizationId },
    });
    if (!p) throw new NotFoundException("Pasien tidak ditemukan");
    return p;
  }
  async list(a: Actor, input: unknown) {
    const { page, limit, q } = parse(paging, input);
    const where = {
      organizationId: a.organizationId,
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" as const } },
              { number: { contains: q, mode: "insensitive" as const } },
              { identity: { contains: q, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.db.$transaction([
      this.db.patient.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
      this.db.patient.count({ where }),
    ]);
    return { items, total, page, limit };
  }
  async duplicates(
    a: Actor,
    name: string,
    birthDate: string,
    identity?: string,
  ) {
    return this.db.patient.findMany({
      where: {
        organizationId: a.organizationId,
        OR: [
          {
            name: { equals: name, mode: "insensitive" },
            birthDate: new Date(birthDate),
          },
          ...(identity ? [{ identity }] : []),
        ],
      },
      select: { id: true, name: true, number: true, birthDate: true },
      take: 20,
    });
  }
  async duplicateList(a: Actor, input: unknown) {
    const v = parse(paging, input);
    const condition = Prisma.sql`p."organizationId" = ${a.organizationId}
      AND EXISTS (SELECT 1 FROM "Patient" q WHERE q."organizationId" = p."organizationId" AND q.id <> p.id
        AND ((lower(btrim(q.name)) = lower(btrim(p.name)) AND q."birthDate" = p."birthDate")
          OR (nullif(btrim(p.identity),'') IS NOT NULL AND btrim(q.identity) = btrim(p.identity))))
      ${v.q ? Prisma.sql`AND (p.name ILIKE ${"%" + v.q + "%"} OR p.number ILIKE ${"%" + v.q + "%"} OR p.identity ILIKE ${"%" + v.q + "%"})` : Prisma.empty}`;
    const [items, counts] = await this.db.$transaction([
      this.db.$queryRaw<
        any[]
      >`SELECT p.id, p.number, p.name, p."birthDate", p.sex FROM "Patient" p WHERE ${condition} ORDER BY p."createdAt" DESC, p.id DESC OFFSET ${(v.page - 1) * v.limit} LIMIT ${v.limit}`,
      this.db.$queryRaw<
        any[]
      >`SELECT count(*)::int total FROM "Patient" p WHERE ${condition}`,
    ]);
    return { items, total: counts[0].total, page: v.page, limit: v.limit };
  }
  async create(a: Actor, input: unknown) {
    const v = parse(patientSchema, input);
    const duplicates = await this.duplicates(
      a,
      v.name,
      v.birthDate,
      v.identity,
    );
    const patient = await this.db.patient.create({
      data: {
        ...v,
        birthDate: new Date(v.birthDate),
        organizationId: a.organizationId,
      },
    });
    return { patient, duplicates };
  }
  async update(a: Actor, patientId: string, input: unknown) {
    const v = parse(
      patientSchema.extend({ revision: z.number().int().min(0) }),
      input,
    );
    const { revision, ...data } = v,
      pid = parse(id, patientId);
    return this.db.$transaction(
      async (tx) => {
        const old = await tx.patient.findFirst({
          where: { id: pid, organizationId: a.organizationId },
        });
        if (!old) throw new NotFoundException("Pasien tidak ditemukan");
        const changed = await tx.patient.updateMany({
          where: { id: pid, organizationId: a.organizationId, revision },
          data: {
            ...data,
            identity: data.identity || null,
            address: data.address ?? null,
            contact: data.contact || null,
            guardian: data.guardian ?? null,
            birthDate: new Date(data.birthDate),
            revision: { increment: 1 },
          },
        });
        if (!changed.count)
          throw new ConflictException(
            "Data telah diubah. Muat ulang sebelum menyimpan.",
          );
        const patient = await tx.patient.findUniqueOrThrow({
          where: { id: pid },
        });
        const contextChanged =
          old.name !== patient.name ||
          old.identity !== patient.identity ||
          old.sex !== patient.sex ||
          old.birthDate.getTime() !== patient.birthDate.getTime();
        if (contextChanged) {
          const records = await tx.examinationRecord.findMany({
            where: {
              patientId: pid,
              organizationId: a.organizationId,
              status: { in: ["draft", "pending_review"] },
              finalizedAt: null,
            },
            include: { results: true },
            orderBy: { id: "asc" },
          });
          for (const record of records) {
            const claim = await tx.examinationRecord.updateMany({
              where: {
                id: record.id,
                revision: record.revision,
                status: record.status,
                finalizedAt: null,
              },
              data: { status: "draft", revision: { increment: 1 } },
            });
            if (!claim.count)
              throw new ConflictException(
                "Pemeriksaan berubah; ulangi koreksi identitas",
              );
            for (const result of record.results) {
              let snapshot;
              try {
                snapshot = refreshReferenceSnapshot(result.snapshot, {
                  ...record,
                  patient,
                });
              } catch {
                throw new BadRequestException(
                  "Koreksi identitas memerlukan peninjauan konteks pemeriksaan yang belum final oleh petugas",
                );
              }
              await tx.testResult.update({
                where: { id: result.id },
                data: {
                  snapshot: JSON.parse(JSON.stringify(snapshot)),
                  revision: { increment: 1 },
                  reviewState: "unreviewed",
                  reviewedRevision: null,
                  verifiedAt: null,
                  verifiedById: null,
                  verifiedByName: null,
                },
              });
            }
            await tx.auditEvent.create({
              data: {
                userId: a.id,
                organizationId: a.organizationId,
                resourceId: record.id,
                action: "PATIENT_CONTEXT_CHANGED_REVIEW_RESET",
              },
            });
          }
        }
        return patient;
      },
      { timeout: 15000 },
    );
  }
}
@ApiTags("Pasien")
@Controller("patients")
export class PatientsController {
  constructor(private service: PatientsService) {}
  @Require("patient.read") @Post("duplicate-search") duplicateList(
    @Req() r: AuthRequest,
    @Body() input: unknown,
  ) {
    return this.service.duplicateList(r.actor, input);
  }
  @Require("patient.read") @Post("search") search(
    @Req() r: AuthRequest,
    @Body() q: unknown,
  ) {
    return this.service.list(r.actor, q);
  }
  @Require("patient.write") @Post("duplicates") duplicates(
    @Req() r: AuthRequest,
    @Body() b: unknown,
  ) {
    const v = parse(patientSchema, b);
    return this.service.duplicates(r.actor, v.name, v.birthDate, v.identity);
  }
  @Require("patient.read") @Get() list(
    @Req() r: AuthRequest,
    @Query() q: unknown,
  ) {
    return this.service.list(r.actor, q);
  }
  @Require("patient.read") @Get(":id") get(
    @Req() r: AuthRequest,
    @Param("id") p: string,
  ) {
    return this.service.get(r.actor, p);
  }
  @Require("patient.write") @Post() create(
    @Req() r: AuthRequest,
    @Body() b: unknown,
  ) {
    return this.service.create(r.actor, b);
  }
  @Require("patient.write") @Patch(":id") update(
    @Req() r: AuthRequest,
    @Param("id") p: string,
    @Body() b: unknown,
  ) {
    return this.service.update(r.actor, p, b);
  }
}
@Module({
  controllers: [PatientsController],
  providers: [PatientsService],
  exports: [PatientsService],
})
export class PatientsModule {}
