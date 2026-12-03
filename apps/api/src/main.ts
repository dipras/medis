import "reflect-metadata";
import "dotenv/config";
import { NestFactory } from "@nestjs/core";
import { SwaggerModule } from "@nestjs/swagger";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { AppModule, SafeErrorFilter } from "./app";
import { Database } from "./common/database";
import { openApi } from "./common/openapi";
export async function createApp() {
  if (!process.env.DATABASE_URL || !process.env.APP_ORIGIN)
    throw Error("DATABASE_URL dan APP_ORIGIN wajib");
  new Intl.DateTimeFormat("en", {
    timeZone: process.env.FACILITY_TIMEZONE ?? "Asia/Jakarta",
  }).format();
  if (
    process.env.NODE_ENV === "production" &&
    !process.env.APP_ORIGIN.startsWith("https://")
  )
    throw Error("Produksi memerlukan HTTPS");
  const app = await NestFactory.create(AppModule, { logger: ["warn"] });
  app.setGlobalPrefix("api");
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({
    origin: process.env.APP_ORIGIN,
    credentials: true,
    allowedHeaders: ["Content-Type", "X-CSRF-Token"],
  });
  app.useGlobalFilters(new SafeErrorFilter());
  app.enableShutdownHooks();
  await app.get(Database).$connect();
  const express = app.getHttpAdapter().getInstance();
  express.disable("x-powered-by");
  express.use("/api", (_req: any, res: any, next: any) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  if (process.env.NODE_ENV !== "production") {
    SwaggerModule.setup("api/docs", app, openApi(app));
  }
  return app;
}
if (require.main === module)
  createApp()
    .then((app) => app.listen(Number(process.env.PORT ?? 3000), "0.0.0.0"))
    .catch(() => {
      process.stderr.write(
        "Startup gagal: periksa konfigurasi dan koneksi database.\n",
      );
      process.exit(1);
    });
