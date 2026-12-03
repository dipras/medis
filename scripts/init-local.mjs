import { access, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
try {
  await access(".env");
  console.log(".env sudah ada; tidak diubah.");
  process.exit(0);
} catch {}
const password = randomBytes(18).toString("hex");
const demo = randomBytes(18).toString("base64url");
await writeFile(
  ".env",
  [
    "NODE_ENV=development",
    "PORT=3000",
    "APP_ORIGIN=http://localhost:5173",
    "DATABASE_URL=postgresql://mandiri:" + password + "@localhost:5432/mandiri",
    "POSTGRES_PASSWORD=" + password,
    "PRIVATE_STORAGE=./private/attachments",
    "DEMO_SEED=true",
    "DEMO_PASSWORD=" + demo,
    "",
  ].join("\n"),
  { flag: "wx" },
);
console.log(".env lokal dibuat dengan kredensial acak. Tidak untuk produksi.");
