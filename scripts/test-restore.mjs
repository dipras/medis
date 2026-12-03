import "dotenv/config";
import pg from "pg";
import { execFileSync, spawnSync } from "node:child_process";
import { readFile, writeFile, cp, access } from "node:fs/promises";
import { createHash, randomBytes } from "node:crypto";
import { resolve } from "node:path";
const source = new URL(process.env.DATABASE_URL);
if (!source.pathname.endsWith("_test"))
  throw Error("Uji restore wajib memakai sumber DB _test");
const target = new URL(source);
target.pathname = "/mandiri_restore_" + Date.now() + "_test";
const backup = "private/restore-test-" + Date.now();
const from = new pg.Client({ connectionString: source.toString() });
await from.connect();
await from.query('CREATE DATABASE "' + target.pathname.slice(1) + '"');
const env = {
  ...process.env,
  RESTORE_DATABASE_URL: target.toString(),
  RESTORE_STORAGE: backup + "-restored",
};
execFileSync(process.execPath, ["scripts/backup.mjs", backup], {
  env,
  stdio: "inherit",
});
execFileSync(process.execPath, ["scripts/restore.mjs", backup], {
  env,
  stdio: "inherit",
});
const to = new pg.Client({ connectionString: target.toString() });
await to.connect();
for (const table of [
  "Patient",
  "ExaminationRecord",
  "ReportVersion",
  "Attachment",
  "AuditEvent",
  "ResultReview",
  "PanelVersion",
  "Specimen",
  "WorkNotification",
  "LoginAttempt",
  "AiGuideline",
  "Category",
  "TestDefinition",
  "ResultTemplate",
  "PanelDefinition",
]) {
  const a = await from.query('SELECT count(*)::int count FROM "' + table + '"');
  const b = await to.query('SELECT count(*)::int count FROM "' + table + '"');
  if (a.rows[0].count !== b.rows[0].count)
    throw Error("Jumlah " + table + " berbeda");
}
const sourceBarcodes = await from.query(
  'SELECT id,barcode FROM "Specimen" ORDER BY id',
);
const guidelineQuery = 'SELECT * FROM "AiGuideline" ORDER BY id';
if (
  JSON.stringify((await from.query(guidelineQuery)).rows) !==
  JSON.stringify((await to.query(guidelineQuery)).rows)
)
  throw Error("Isi, versi atau persetujuan pedoman AI berbeda setelah restore");
for (const table of [
  "Category",
  "TestDefinition",
  "ResultTemplate",
  "PanelDefinition",
]) {
  const query = `SELECT id,code,"nameKey","codeKey","deletedAt",active FROM "${table}" ORDER BY id`;
  const original = await from.query(query),
    restored = await to.query(query);
  if (JSON.stringify(original.rows) !== JSON.stringify(restored.rows))
    throw Error(
      "Status hapus dan kunci master berbeda setelah restore: " + table,
    );
}
const reviewerQuery =
  'SELECT id,"reviewerId" FROM "ExaminationRecord" ORDER BY id';
if (
  JSON.stringify((await from.query(reviewerQuery)).rows) !==
  JSON.stringify((await to.query(reviewerQuery)).rows)
)
  throw Error("Penugasan dokter berbeda setelah restore");
const restoredBarcodes = await to.query(
  'SELECT id,barcode FROM "Specimen" ORDER BY id',
);
if (
  JSON.stringify(sourceBarcodes.rows) !== JSON.stringify(restoredBarcodes.rows)
)
  throw Error("Barcode spesimen berbeda setelah restore");
const sequence = await to.query(
  "SELECT nextval('specimen_barcode_seq')::text AS value",
);
const collision = await to.query('SELECT 1 FROM "Specimen" WHERE barcode=$1', [
  "SP-" + sequence.rows[0].value,
]);
if (collision.rowCount)
  throw Error("Sequence barcode berbenturan setelah restore");
const attachments = await to.query(
  'SELECT "storageKey","sha256" FROM "Attachment"',
);
for (const f of attachments.rows) {
  const buffer = await readFile(resolve(env.RESTORE_STORAGE, f.storageKey));
  if (createHash("sha256").update(buffer).digest("hex") !== f.sha256)
    throw Error("Hash lampiran berbeda");
}
const wrongKey = backup + "-wrong.key";
await writeFile(wrongKey, randomBytes(32));
const wrong = spawnSync(process.execPath, ["scripts/restore.mjs", backup], {
  env: {
    ...env,
    BACKUP_KEY_FILE: wrongKey,
    RESTORE_STORAGE: backup + "-wrong-restored",
  },
  windowsHide: true,
  stdio: "pipe",
});
if (wrong.status === 0) throw Error("Kunci salah diterima");
const corrupt = backup + "-corrupt";
await cp(backup, corrupt, { recursive: true });
const dump = await readFile(resolve(corrupt, "database.dump.enc"));
dump[dump.length - 1] ^= 1;
await writeFile(resolve(corrupt, "database.dump.enc"), dump);
const tampered = spawnSync(process.execPath, ["scripts/restore.mjs", corrupt], {
  env: { ...env, RESTORE_STORAGE: backup + "-corrupt-restored" },
  windowsHide: true,
  stdio: "pipe",
});
if (tampered.status === 0) throw Error("Backup rusak diterima");
const missing = backup + "-missing";
const absent = spawnSync(process.execPath, ["scripts/backup.mjs", missing], {
  env: {
    ...env,
    BACKUP_STORAGE_MODE: "local",
    PRIVATE_STORAGE: backup + "-does-not-exist",
  },
  windowsHide: true,
  stdio: "pipe",
});
if (absent.status === 0) throw Error("Lampiran hilang tidak memblokir backup");
try {
  await access(resolve(missing, "ready.json"));
  throw Error("Backup gagal diberi tanda berhasil");
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
await from.end();
await to.end();
console.log(
  "Uji restore lulus: jumlah entitas dan hash seluruh lampiran sesuai.",
);
