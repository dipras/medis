import {
  Body,
  Controller,
  Get,
  Module,
  NotFoundException,
  Param,
  Patch,
  Query,
  Req,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import { Database } from "../common/database";
import { Actor, AuthRequest, Require } from "../common/security";
import { id, paging, parse } from "../common/validation";
@ApiTags("Notifikasi pekerjaan")
@Controller("notifications")
export class NotificationsController {
  constructor(private db: Database) {}
  private scope(a: Actor) {
    return {
      userId: a.id,
      organizationId: a.organizationId,
      record: {
        organizationId: a.organizationId,
      },
    };
  }
  @Require("medical.read") @Get() async list(
    @Req() req: AuthRequest,
    @Query() input: unknown,
  ) {
    const v = parse(paging, input),
      where = this.scope(req.actor);
    const [items, total, unread] = await this.db.$transaction([
      this.db.workNotification.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (v.page - 1) * v.limit,
        take: v.limit,
        select: {
          id: true,
          kind: true,
          createdAt: true,
          readAt: true,
          record: { select: { id: true, number: true, status: true } },
        },
      }),
      this.db.workNotification.count({ where }),
      this.db.workNotification.count({ where: { ...where, readAt: null } }),
    ]);
    return { items, total, unread, page: v.page, limit: v.limit };
  }
  @Require("medical.read") @Patch(":id/read") async read(
    @Req() req: AuthRequest,
    @Param("id") notificationId: string,
    @Body() input: unknown,
  ) {
    parse(z.strictObject({}), input);
    const where = { ...this.scope(req.actor), id: parse(id, notificationId) };
    if (
      !(await this.db.workNotification.findFirst({
        where,
        select: { id: true },
      }))
    )
      throw new NotFoundException();
    await this.db.workNotification.updateMany({
      where: { ...where, readAt: null },
      data: { readAt: new Date() },
    });
    return { message: "Notifikasi telah dibaca" };
  }
}
@Module({ controllers: [NotificationsController] })
export class NotificationsModule {}
