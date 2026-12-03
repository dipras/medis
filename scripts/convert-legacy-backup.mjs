import "dotenv/config";
import { createReadStream } from "node:fs";
import {
  readFile,
  writeFile,
  mkdir,
  mkdtemp,
  rm,
  lstat,
} from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { pipeline } from "node:stream/promises";
import { backupKey, encryptFile, storageKey } from "./backup-crypto.mjs";
if (!process.argv[2] || !process.argv[3])
  throw Error("Gunakan <backup-format-1-terpercaya> <direktori-format-2-baru>");
const source = resolve(process.argv[2]),
  target = resolve(process.argv[3]);
const old = JSON.parse(
  await readFile(resolve(source, "manifest.json"), "utf8"),
);
if (old.format !== 1) throw Error("Sumber harus backup Medis format 1");
// Extract the attachment COPY data as text. No SQL is executed and no DB is connected.
const child = spawn(
  "docker",
  [
    "compose",
    "exec",
    "-T",
    "db",
    "pg_restore",
    "--data-only",
    "--table=Attachment",
    "--file=-",
  ],
  { windowsHide: true },
);
let errors = "",
  columns = null,
  found = false;
const inventory = [];
child.stderr.on("data", (c) => (errors += c));
const done = new Promise((res, rej) => {
  child.on("error", rej);
  child.on("close", (code) =>
    code === 0 ? res() : rej(Error(errors || "Arsip lama tidak dapat dibaca")),
  );
});
const input = pipeline(
  createReadStream(resolve(source, "database.dump")),
  child.stdin,
);
try {
  for await (const line of createInterface({
    input: child.stdout,
    crlfDelay: Infinity,
  })) {
    const header = /^COPY public\."Attachment" \((.+)\) FROM stdin;$/.exec(
      line,
    );
    if (header) {
      columns = header[1].split(",").map((s) => s.trim().replaceAll('"', ""));
      found = true;
      continue;
    }
    if (line === "\\.") {
      columns = null;
      continue;
    }
    if (!columns) continue;
    const cells = line.split("\t"),
      get = (name) => cells[columns.indexOf(name)];
    const key = storageKey(get("storageKey")),
      sha256 = get("sha256"),
      size = Number(get("size"));
    if (!/^[a-f0-9]{64}$/i.test(sha256) || !Number.isInteger(size) || size < 0)
      throw Error("Inventaris arsip lama tidak valid");
    inventory.push({ storageKey: key, sha256, size });
  }
  await Promise.all([input, done]);
} catch (e) {
  child.kill();
  await Promise.allSettled([input, done]);
  throw e;
}
if (!found)
  throw Error("Inventaris Attachment tidak ditemukan; konversi diblokir");
await mkdir(dirname(target), { recursive: true });
await mkdir(target);
const work = await mkdtemp(resolve(target, ".work-"));
try {
  const key = await backupKey(true);
  await mkdir(resolve(target, "attachments"));
  for (const file of inventory) {
    const path = resolve(source, "attachments", file.storageKey),
      stat = await lstat(path);
    if (!stat.isFile() || stat.isSymbolicLink())
      throw Error("Lampiran lama tidak valid");
    const actual = await encryptFile(
      path,
      resolve(target, "attachments", file.storageKey + ".enc"),
      key,
    );
    if (actual.sha256 !== file.sha256 || actual.size !== file.size)
      throw Error(
        "Lampiran lama hilang atau berbeda dengan inventaris database",
      );
  }
  const databaseFile = await encryptFile(
    resolve(source, "database.dump"),
    resolve(target, "database.dump.enc"),
    key,
  );
  await writeFile(
    resolve(work, "manifest.json"),
    JSON.stringify(
      {
        format: 2,
        createdAt: old.createdAt,
        database: old.database,
        databaseFile,
        attachments: inventory,
        convertedFrom: 1,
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
      convertedFrom: 1,
    }),
  );
  console.log(
    "Backup lama dikonversi dan hash lampiran diverifikasi; sumber dan database aplikasi tidak diubah.",
  );
} finally {
  if (!work.startsWith(target + "\\") && !work.startsWith(target + "/"))
    throw Error("Unsafe cleanup");
  await rm(work, { recursive: true, force: true });
}
