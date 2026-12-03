import {
  Body,
  Controller,
  Get,
  Module,
  Post,
  Req,
  Res,
  UnauthorizedException,
  ForbiddenException,
  ConflictException,
} from "@nestjs/common";
import { ApiBody, ApiTags } from "@nestjs/swagger";
import { randomBytes } from "node:crypto";
import * as argon2 from "argon2";
import { Request, Response } from "express";
import { z } from "zod";
import { Database } from "../common/database";
import { AuthRequest, hash, permissions, Public } from "../common/security";
import { parse, text } from "../common/validation";
import {
  accountLoginKey,
  legacyLoginKey,
  loginWindowMs,
  networkLoginKey,
} from "../common/login-limits";
const cookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/api",
  maxAge: 8 * 60 * 60 * 1000,
});
@ApiTags("Sesi")
@Controller("auth")
export class AuthController {
  constructor(private db: Database) {}
  @Public()
  @Post("login")
  @ApiBody({
    schema: {
      type: "object",
      required: ["username", "password"],
      properties: {
        username: { type: "string" },
        password: { type: "string" },
      },
    },
  })
  async login(
    @Body() input: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (req.headers.origin !== process.env.APP_ORIGIN)
      throw new ForbiddenException("Origin tidak valid");
    const v = parse(
      z.strictObject({ username: text, password: z.string().min(1).max(200) }),
      input,
    );
    const key = accountLoginKey(v.username);
    const legacyKey = legacyLoginKey(req.ip, v.username);
    const ipKey = networkLoginKey(req.ip);
    const blocked = (until: Date) =>
      new UnauthorizedException({
        message:
          "Terlalu banyak percobaan login. Tunggu hingga waktu pembatasan selesai atau hubungi administrator.",
        blockedUntil: until.toISOString(),
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((until.getTime() - Date.now()) / 1000),
        ),
      });
    let blockedUntil: Date | null = null;
    for (const k of [key, legacyKey, ipKey]) {
      const attempt = await this.db.loginAttempt.findUnique({
        where: { key: k },
      });
      if (
        attempt?.blockedUntil &&
        attempt.blockedUntil > new Date() &&
        (!blockedUntil || attempt.blockedUntil > blockedUntil)
      )
        blockedUntil = attempt.blockedUntil;
    }
    if (blockedUntil) throw blocked(blockedUntil);
    const user = await this.db.user.findUnique({
      where: { username: v.username },
    });
    const dummy =
      "$argon2id$v=19$m=65536,t=3,p=4$ZGVtb2RlbW9kZW1vZGVtbw$Eno82DIep+HGIv8kI1gZW/YJLy85u3udOK+yIs2TiWQ";
    const valid = await argon2
      .verify(user?.passwordHash ?? dummy, v.password)
      .catch(() => false);
    if (!user || !user.active || !valid) {
      await this.db.$transaction(async (tx) => {
        for (const k of [key, ipKey]) {
          const now = new Date();
          await tx.loginAttempt.updateMany({
            where: {
              key: k,
              OR: [
                { blockedUntil: { lte: now } },
                {
                  blockedUntil: null,
                  windowStartedAt: {
                    lte: new Date(now.getTime() - loginWindowMs),
                  },
                },
              ],
            },
            data: { count: 0, blockedUntil: null, windowStartedAt: now },
          });
          const a = await tx.loginAttempt.upsert({
            where: { key: k },
            create: { key: k, count: 1 },
            update: { count: { increment: 1 } },
          });
          const threshold = k === key ? 5 : 30;
          if (a.count >= threshold)
            await tx.loginAttempt.update({
              where: { key: k },
              data: {
                count: 0,
                blockedUntil: new Date(Date.now() + loginWindowMs),
              },
            });
        }
      });
      await this.db.auditEvent.create({ data: { action: "LOGIN_FAILURE" } });
      throw new UnauthorizedException(
        "Nama pengguna atau kata sandi tidak sesuai",
      );
    }
    await this.db.loginAttempt.deleteMany({
      where: { key: { in: [key, legacyKey] } },
    });
    const token = randomBytes(32).toString("hex");
    const csrf = randomBytes(24).toString("hex");
    await this.db.session.create({
      data: {
        id: hash(token),
        csrf,
        userId: user.id,
        expiresAt: new Date(Date.now() + 8 * 3600000),
      },
    });
    await this.db.auditEvent.create({
      data: {
        userId: user.id,
        organizationId: user.organizationId,
        action: "LOGIN",
      },
    });
    res.cookie("session", token, cookieOptions());
    return {
      user: {
        id: user.id,
        name: user.name,
        role: user.role,
        organizationId: user.organizationId,
        categories: user.categories,
      },
      csrf,
      permissions: permissions[user.role],
    };
  }
  @Get("me") me(@Req() req: AuthRequest) {
    return {
      user: req.actor,
      csrf: req.csrf,
      permissions: permissions[req.actor.role],
    };
  }
  @Get("sessions") sessions(@Req() req: AuthRequest) {
    return this.db.session
      .findMany({
        where: { userId: req.actor.id, expiresAt: { gt: new Date() } },
        select: { id: true, expiresAt: true },
        orderBy: { expiresAt: "desc" },
      })
      .then((rows) =>
        rows.map((row) => ({
          expiresAt: row.expiresAt,
          current: row.id === req.sessionId,
        })),
      );
  }
  @Post("sessions/revoke-other") async revokeOther(@Req() req: AuthRequest) {
    const result = await this.db.session.deleteMany({
      where: { userId: req.actor.id, id: { not: req.sessionId } },
    });
    await this.db.auditEvent.create({
      data: {
        organizationId: req.actor.organizationId,
        userId: req.actor.id,
        resourceId: req.actor.id,
        action: "OTHER_SESSIONS_REVOKED",
      },
    });
    return { revoked: result.count };
  }
  @Post("password") async password(
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    const v = parse(
      z.strictObject({
        currentPassword: z.string().min(1).max(200),
        newPassword: z.string().min(12).max(200),
      }),
      body,
    );
    const user = await this.db.user.findUniqueOrThrow({
      where: { id: req.actor.id },
    });
    if (!(await argon2.verify(user.passwordHash, v.currentPassword)))
      throw new ForbiddenException("Kata sandi saat ini tidak sesuai");
    const passwordHash = await argon2.hash(v.newPassword, {
      type: argon2.argon2id,
    });
    await this.db.$transaction(async (tx) => {
      const changed = await tx.user.updateMany({
        where: { id: user.id, passwordHash: user.passwordHash },
        data: { passwordHash },
      });
      if (!changed.count)
        throw new ConflictException("Kata sandi telah berubah. Masuk ulang.");
      await tx.session.deleteMany({
        where: { userId: user.id, id: { not: req.sessionId } },
      });
      await tx.auditEvent.create({
        data: {
          organizationId: user.organizationId,
          userId: user.id,
          resourceId: user.id,
          action: "PASSWORD_CHANGED",
        },
      });
    });
    return { message: "Kata sandi diubah dan sesi lain dicabut" };
  }
  @Post("logout") async logout(
    @Req() req: AuthRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.db.session.deleteMany({ where: { id: req.sessionId } });
    res.clearCookie("session", cookieOptions());
    return { message: "Sesi berakhir" };
  }
}
@Module({ controllers: [AuthController] })
export class AuthModule {}
