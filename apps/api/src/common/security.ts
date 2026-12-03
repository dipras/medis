import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { createHash, timingSafeEqual } from "node:crypto";
import { Request } from "express";
import { Database } from "./database";
export const roles = ["admin"] as const;
const inputPermissions = [
  "patient.read",
  "medical.read",
  "result.write",
  "result.enter",
  "record.create",
];
const verificationPermissions = [
  "patient.read",
  "medical.read",
  "result.write",
  "verify",
  "diagnosis.write",
  "recommendation.write",
  "critical.approve",
];
export const inputRoles = roles;
export const verificationRoles = roles;
export const clinicalStaffRoles = roles;
const adminPermissions = [
  "catalog.write",
  "catalog.examinations.write",
  "users.manage",
  "audit.read",
  "record.assign",
];
export const permissions: Record<string, string[]> = {
  admin: [
    ...new Set([
      ...adminPermissions,
      ...inputPermissions,
      ...verificationPermissions,
      "patient.write",
      "metadata.read",
    ]),
  ],
};
export type Actor = {
  id: string;
  name: string;
  role: string;
  organizationId: string;
  categories: string[];
  username: string;
};
export type AuthRequest = Request & {
  actor: Actor;
  sessionId: string;
  csrf: string;
};
export const Public = () => SetMetadata("public", true);
export const Require = (...p: string[]) => SetMetadata("permissions", p);
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export function can(a: Actor, p: string) {
  return (permissions[a.role] ?? []).includes(p);
}
export function requirePermission(a: Actor, p: string) {
  if (!can(a, p)) throw new ForbiddenException("Kewenangan tidak mencukupi");
}
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private db: Database,
    private reflector: Reflector,
  ) {}
  async canActivate(ctx: ExecutionContext) {
    if (
      this.reflector.getAllAndOverride("public", [
        ctx.getHandler(),
        ctx.getClass(),
      ])
    )
      return true;
    const req = ctx.switchToHttp().getRequest<AuthRequest>();
    const token = req.cookies?.session;
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token))
      throw new UnauthorizedException("Silakan masuk");
    const session = await this.db.session.findUnique({
      where: { id: hash(token) },
      include: { user: true },
    });
    if (!session || session.expiresAt < new Date() || !session.user.active)
      throw new UnauthorizedException("Sesi kedaluwarsa");
    const { id, name, role, organizationId, categories, username } =
      session.user;
    req.actor = { id, name, role, organizationId, categories, username };
    req.sessionId = session.id;
    req.csrf = session.csrf;
    for (const p of this.reflector.getAllAndOverride<string[]>("permissions", [
      ctx.getHandler(),
      ctx.getClass(),
    ]) ?? [])
      requirePermission(req.actor, p);
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      const supplied = req.headers["x-csrf-token"];
      const suppliedBytes =
        typeof supplied === "string" ? Buffer.from(supplied) : null;
      const expectedBytes = Buffer.from(session.csrf);
      if (
        req.headers.origin !== process.env.APP_ORIGIN ||
        !suppliedBytes ||
        suppliedBytes.length !== expectedBytes.length ||
        !timingSafeEqual(suppliedBytes, expectedBytes)
      )
        throw new ForbiddenException("CSRF tidak valid");
    }
    // Audit metadata only; never log request/query/body or medical values.
    await this.db.auditEvent.create({
      data: {
        userId: id,
        organizationId,
        action: req.method + ":" + (req.route?.path ?? "resource"),
        resourceId: typeof req.params.id === "string" ? req.params.id : null,
      },
    });
    return true;
  }
}
