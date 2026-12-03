import {
  Body,
  Controller,
  Get,
  Module,
  Post,
  Req,
  HttpException,
} from "@nestjs/common";
import { mkdir, readFile, readdir, writeFile, rename } from "node:fs/promises";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AuthRequest, Require } from "../common/security";
import { parse } from "../common/validation";
import { Database } from "../common/database";
import { scannerAvailable } from "../common/scanner";

const folder = () => resolve(process.env.OPERATIONS_DIR ?? "private/ops");
async function read(name: string, fallback: any) {
  try {
    return JSON.parse(await readFile(resolve(folder(), name), "utf8"));
  } catch (e: any) {
    if (e.code === "ENOENT") return fallback;
    throw e;
  }
}
@Controller("operations")
export class OperationsController {
  constructor(private db: Database) {}
  @Require("users.manage") @Get() async status() {
    const [config, status, scannerReady] = await Promise.all([
      read("config.json", { enabled: true, intervalHours: 24 }),
      read("status.json", {}),
      scannerAvailable(),
    ]);
    const online =
      !!status.heartbeat && Date.now() - Date.parse(status.heartbeat) < 90000;
    return {
      config,
      ...status,
      workerOnline: online,
      scannerConfigured: !!process.env.CLAMAV_HOST,
      scannerReady,
      https: process.env.APP_ORIGIN?.startsWith("https://"),
      timeZone: process.env.FACILITY_TIMEZONE ?? "Asia/Jakarta",
    };
  }
  @Require("users.manage") @Post("schedule") async schedule(
    @Req() r: AuthRequest,
    @Body() input: unknown,
  ) {
    const v = parse(
      z.strictObject({
        enabled: z.boolean(),
        intervalHours: z.number().int().min(1).max(168),
      }),
      input,
    );
    await mkdir(folder(), { recursive: true });
    const temporary = "config-" + randomUUID() + ".tmp";
    await writeFile(resolve(folder(), temporary), JSON.stringify(v), {
      flag: "wx",
    });
    await rename(
      resolve(folder(), temporary),
      resolve(folder(), "config.json"),
    );
    await this.db.auditEvent.create({
      data: {
        userId: r.actor.id,
        organizationId: r.actor.organizationId,
        action: "BACKUP_SCHEDULE_CHANGED",
      },
    });
    return v;
  }
  @Require("users.manage") @Post("backup") async backup(@Req() r: AuthRequest) {
    const jobs = resolve(folder(), "requests");
    await mkdir(jobs, { recursive: true });
    if ((await readdir(jobs)).length >= 10)
      throw new HttpException("Antrean backup penuh", 429);
    const id = randomUUID();
    await writeFile(
      resolve(jobs, id + ".json"),
      JSON.stringify({ id, requestedAt: new Date().toISOString() }),
      { flag: "wx" },
    );
    await this.db.auditEvent.create({
      data: {
        userId: r.actor.id,
        organizationId: r.actor.organizationId,
        resourceId: id,
        action: "BACKUP_REQUESTED",
      },
    });
    return { id, status: "queued" };
  }
}
@Module({ controllers: [OperationsController] })
export class OperationsModule {}
