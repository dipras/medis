import "dotenv/config";
import pg from "pg";
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const source = new URL(process.env.DATABASE_URL);
if (process.env.NODE_ENV === "production")
  throw Error("Pengujian tidak boleh menggunakan produksi");
const target = new URL(source);
target.pathname = source.pathname + "_test";
const database = target.pathname.slice(1);
if (!/^[a-z_][a-z0-9_]*_test$/.test(database))
  throw Error("Nama DB uji harus aman dan berakhiran _test");
const client = new pg.Client({ connectionString: source.toString() });
await client.connect();
const found = await client.query("SELECT 1 FROM pg_database WHERE datname=$1", [
  database,
]);
if (!found.rowCount) await client.query('CREATE DATABASE "' + database + '"');
await client.end();
const env = {
  ...process.env,
  DATABASE_URL: target.toString(),
  NODE_ENV: "test",
  DEMO_SEED: "true",
};
writeFileSync(
  ".env.test",
  "NODE_ENV=test\nDATABASE_URL=" +
    target +
    "\nAPP_ORIGIN=" +
    process.env.APP_ORIGIN +
    "\nPRIVATE_STORAGE=./private/test-attachments\nDEMO_SEED=true\nDEMO_PASSWORD=" +
    process.env.DEMO_PASSWORD +
    "\n",
);
execFileSync(
  process.execPath,
  ["node_modules/prisma/build/index.js", "migrate", "deploy"],
  { env, stdio: "inherit" },
);
execFileSync(
  process.execPath,
  [
    "node_modules/tsx/dist/cli.mjs",
    "--tsconfig",
    "apps/api/tsconfig.json",
    "prisma/seed.ts",
  ],
  { env, stdio: "inherit" },
);
execFileSync(
  process.execPath,
  ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "apps/api/tsconfig.json", "prisma/test-fixtures.ts"],
  { env, stdio: "inherit" },
);
