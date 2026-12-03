import {
  Catch,
  ExceptionFilter,
  ArgumentsHost,
  HttpException,
  Module,
} from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { Prisma } from "@prisma/client";
import { DatabaseModule } from "./common/database";
import { SessionGuard } from "./common/security";
import { AuthModule } from "./modules/auth";
import { PatientsModule } from "./modules/patients";
import { CatalogModule } from "./modules/catalog";
import { RecordsModule } from "./modules/records";
import { ReportsModule } from "./modules/reports";
import { OperationsModule } from "./modules/operations";
import { AdminModule } from "./modules/admin";
import { WorklistsModule } from "./modules/worklists";
import { SpecimensModule } from "./modules/specimens";
import { NotificationsModule } from "./modules/notifications";
import { AiModule } from "./modules/ai";
@Catch()
export class SafeErrorFilter implements ExceptionFilter {
  catch(e: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse();
    if (e instanceof HttpException)
      return res
        .status(e.getStatus())
        .json(
          typeof e.getResponse() === "string"
            ? { message: e.getResponse() }
            : e.getResponse(),
        );
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      const codes: Record<string, [number, string]> = {
        P2002: [409, "Kode atau nomor telah digunakan"],
        P2025: [404, "Data tidak ditemukan"],
        P2003: [400, "Referensi data tidak valid"],
      };
      const [status, message] = codes[e.code] ?? [500, "Kesalahan penyimpanan"];
      return res.status(status).json({ message });
    }
    return res
      .status(500)
      .json({ message: "Terjadi kesalahan internal. Hubungi administrator." });
  }
}
@Module({
  imports: [
    DatabaseModule,
    AuthModule,
    PatientsModule,
    CatalogModule,
    RecordsModule,
    ReportsModule,
    AdminModule,
    OperationsModule,
    WorklistsModule,
    SpecimensModule,
    NotificationsModule,
    AiModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: SessionGuard }],
})
export class AppModule {}
