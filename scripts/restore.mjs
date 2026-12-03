import "dotenv/config";
import { resolve, dirname } from "node:path";
import { readFile, cp, mkdir, access, mkdtemp, rm } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { spawn } from "node:child_process";
import { pipeline } from "node:stream/promises";
import pg from "pg";
import {
  backupKey,
  decryptFile,
  digest,
  storageKey,
} from "./backup-crypto.mjs";
const source = resolve(process.argv[2] ?? "");
if (!process.argv[2] || !process.env.RESTORE_DATABASE_URL)
  throw Error(
    "Tentukan direktori backup dan RESTORE_DATABASE_URL ke database baru",
  );
const url = new URL(process.env.RESTORE_DATABASE_URL),
  active = new URL(process.env.DATABASE_URL);
if (
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  url.port !== active.port ||
  url.pathname === active.pathname
)
  throw Error("Restore wajib ke database lokal baru pada server yang sama");
const database = url.pathname.slice(1);
if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(database))
  throw Error("Nama DB tidak valid");
const storage = resolve(
  process.env.RESTORE_STORAGE ?? "private/restored-attachments",
);
try {
  await access(storage);
  throw Error("Direktori lampiran tujuan harus baru");
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
const tempRoot = resolve("private/restore-work");
await mkdir(tempRoot, { recursive: true });
const work = await mkdtemp(resolve(tempRoot, "run-"));
try {
  const key = await backupKey(),
    ready = JSON.parse(await readFile(resolve(source, "ready.json"), "utf8"));
  if (ready.format !== 2 || !ready.encrypted)
    throw Error("Gunakan backup terenkripsi format 2 yang selesai");
  await decryptFile(
    resolve(source, "manifest.enc"),
    resolve(work, "manifest.json"),
    key,
  );
  const manifest = JSON.parse(
    await readFile(resolve(work, "manifest.json"), "utf8"),
  );
  if (manifest.format !== 2 || !Array.isArray(manifest.attachments))
    throw Error("Manifest tidak valid");
  await decryptFile(
    resolve(source, "database.dump.enc"),
    resolve(work, "database.dump"),
    key,
  );
  const dbHash = await digest(resolve(work, "database.dump"));
  if (
    dbHash.sha256 !== manifest.databaseFile.sha256 ||
    dbHash.size !== manifest.databaseFile.size
  )
    throw Error("Dump rusak");
  await mkdir(resolve(work, "attachments"));
  for (const file of manifest.attachments) {
    const name = storageKey(file.storageKey),
      target = resolve(work, "attachments", name);
    await decryptFile(
      resolve(source, "attachments", name + ".enc"),
      target,
      key,
    );
    const actual = await digest(target);
    if (actual.sha256 !== file.sha256 || actual.size !== file.size)
      throw Error("Lampiran rusak");
  }
  const client = new pg.Client({ connectionString: url.toString() });
  try {
    await client.connect();
    const tables = await client.query(
      "SELECT count(*)::int count FROM information_schema.tables WHERE table_schema='public'",
    );
    if (tables.rows[0].count)
      throw Error("Database tujuan tidak kosong; tidak ada data yang dihapus");
  } finally {
    await client.end();
  }
  const restore = spawn(
    "docker",
    [
      "compose",
      "exec",
      "-T",
      "db",
      "pg_restore",
      "-U",
      decodeURIComponent(url.username),
      "--no-owner",
      "--exit-on-error",
      "--single-transaction",
      "-d",
      database,
    ],
    { windowsHide: true },
  );
  let errors = "";
  restore.stderr.on("data", (c) => (errors += c));
  const done = new Promise((res, rej) => {
    restore.on("error", rej);
    restore.on("close", (code) =>
      code === 0 ? res() : rej(Error(errors || "Restore gagal")),
    );
  });
  await Promise.all([
    pipeline(createReadStream(resolve(work, "database.dump")), restore.stdin),
    done,
  ]);
  await mkdir(dirname(storage), { recursive: true });
  await cp(resolve(work, "attachments"), storage, {
    recursive: true,
    errorOnExist: true,
    force: false,
  });
  console.log(
    "Restore selesai ke DB dan direktori baru; autentikasi enkripsi serta hash semua berkas lulus.",
  );
} finally {
  if (!work.startsWith(tempRoot + "\\") && !work.startsWith(tempRoot + "/"))
    throw Error("Direktori kerja di luar target");
  await rm(work, { recursive: true, force: true });
}
