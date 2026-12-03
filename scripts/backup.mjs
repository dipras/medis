import "dotenv/config";
import { mkdir, writeFile, mkdtemp, rm, lstat } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { resolve, dirname } from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { pipeline } from "node:stream/promises";
import pg from "pg";
import { backupKey, encryptFile, storageKey } from "./backup-crypto.mjs";
const target = resolve(
  process.argv[2] ??
    "private/backups/" + new Date().toISOString().replaceAll(":", "-"),
);
const url = new URL(process.env.DATABASE_URL);
if (!["localhost", "127.0.0.1"].includes(url.hostname))
  throw Error("Backup otomatis hanya untuk database lokal");
const database = url.pathname.slice(1);
if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(database))
  throw Error("Nama database tidak valid");
await mkdir(dirname(target), { recursive: true });
await mkdir(target);
const work = await mkdtemp(resolve(target, ".work-"));
const client = new pg.Client({ connectionString: url.toString() });
try {
  const key = await backupKey(true);
  await client.connect();
  await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  const snapshot = (
    await client.query("SELECT pg_export_snapshot() AS snapshot")
  ).rows[0].snapshot;
  const inventory = (
    await client.query(
      'SELECT "storageKey",sha256,size FROM "Attachment" ORDER BY "storageKey"',
    )
  ).rows;
  const dump = spawn(
    "docker",
    [
      "compose",
      "exec",
      "-T",
      "db",
      "pg_dump",
      "-U",
      decodeURIComponent(url.username),
      "-Fc",
      "--snapshot=" + snapshot,
      database,
    ],
    { windowsHide: true },
  );
  let errors = "";
  dump.stderr.on("data", (c) => (errors += c));
  const done = new Promise((res, rej) => {
    dump.on("error", rej);
    dump.on("close", (code) =>
      code === 0 ? res() : rej(Error(errors || "Backup database gagal")),
    );
  });
  await Promise.all([
    pipeline(
      dump.stdout,
      createWriteStream(resolve(work, "database.dump"), { flags: "wx" }),
    ),
    done,
  ]);
  await client.query("COMMIT");
  let source = resolve(process.env.PRIVATE_STORAGE ?? "private/attachments");
  if (process.env.BACKUP_STORAGE_MODE === "docker") {
    source = resolve(work, "volume");
    await mkdir(source);
    execFileSync(
      "docker",
      ["compose", "cp", "api:/app/private/attachments/.", source],
      { windowsHide: true, stdio: "pipe" },
    );
  }
  await mkdir(resolve(target, "attachments"));
  const sourceInfo = await lstat(source);
  if (!sourceInfo.isDirectory() || sourceInfo.isSymbolicLink())
    throw Error("Direktori lampiran backup tidak valid");
  for (const file of inventory) {
    const name = storageKey(file.storageKey),
      path = resolve(source, name);
    const info = await lstat(path);
    if (!info.isFile() || info.isSymbolicLink())
      throw Error("Lampiran backup bukan berkas biasa");
    const actual = await encryptFile(
      path,
      resolve(target, "attachments", name + ".enc"),
      key,
    );
    if (actual.sha256 !== file.sha256 || actual.size !== file.size)
      throw Error(
        "Lampiran hilang atau hash berbeda; backup tidak dinyatakan berhasil",
      );
  }
  const dumpHash = await encryptFile(
    resolve(work, "database.dump"),
    resolve(target, "database.dump.enc"),
    key,
  );
  await writeFile(
    resolve(work, "manifest.json"),
    JSON.stringify(
      {
        format: 2,
        createdAt: new Date().toISOString(),
        database,
        databaseFile: dumpHash,
        attachments: inventory,
      },
      null,
      2,
    ),
  );
  await encryptFile(
    resolve(work, "manifest.json"),
    resolve(target, "manifest.enc"),
    key,
  );
  await writeFile(
    resolve(target, "ready.json"),
    JSON.stringify({
      format: 2,
      encrypted: true,
      createdAt: new Date().toISOString(),
      attachmentCount: inventory.length,
    }),
  );
  console.log("Backup terenkripsi dan terverifikasi: " + target);
} finally {
  await client.end().catch(() => {});
  if (!work.startsWith(target + "\\") && !work.startsWith(target + "/"))
    throw Error("Direktori kerja di luar target");
  await rm(work, { recursive: true, force: true });
}
