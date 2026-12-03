import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomUUID,
  scryptSync,
} from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import {
  mkdir,
  readFile,
  writeFile,
  open,
  stat,
  rename,
} from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
const windowsHeader = Buffer.from("MEDISKEY01-DPAPI\n");
const portableHeader = Buffer.from("MEDISKEY02\n");
function windowsKey(buffer, protect) {
  const operation = protect ? "Protect" : "Unprotect";
  const script = `Add-Type -AssemblyName System.Security; $bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd()); [Convert]::ToBase64String([System.Security.Cryptography.ProtectedData]::${operation}($bytes, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser))`;
  const result = spawnSync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", script],
    {
      input: buffer.toString("base64"),
      encoding: "utf8",
      windowsHide: true,
      timeout: 15000,
      stdio: ["pipe", "pipe", "pipe"],
    },
  );
  if (result.error || result.status !== 0 || !result.stdout.trim())
    throw Error(
      "Perlindungan kunci DPAPI gagal; gunakan akun Windows pemilik kunci",
    );
  return Buffer.from(result.stdout.trim(), "base64");
}
function storedKey(key) {
  return process.platform === "win32"
    ? Buffer.concat([windowsHeader, windowsKey(key, true)])
    : key;
}
export async function installBackupKey(key, file) {
  if (key.length !== 32) throw Error("Kunci backup harus tepat 32 byte");
  await mkdir(dirname(resolve(file)), { recursive: true });
  await writeFile(resolve(file), storedKey(key), { flag: "wx", mode: 0o600 });
}
function passphraseKey(passphrase, salt) {
  if (typeof passphrase !== "string" || passphrase.length < 16)
    throw Error("Frasa sandi pemulihan minimal 16 karakter");
  return scryptSync(passphrase, salt, 32, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
}
export function exportPortableKey(key, passphrase) {
  if (key.length !== 32) throw Error("Kunci backup harus tepat 32 byte");
  const salt = randomBytes(16),
    iv = randomBytes(12);
  const cipher = createCipheriv(
    "aes-256-gcm",
    passphraseKey(passphrase, salt),
    iv,
  );
  const ciphertext = Buffer.concat([cipher.update(key), cipher.final()]);
  return Buffer.concat([
    portableHeader,
    salt,
    iv,
    cipher.getAuthTag(),
    ciphertext,
  ]);
}
export function importPortableKey(buffer, passphrase) {
  const offset = portableHeader.length;
  if (
    buffer.length !== offset + 76 ||
    !buffer.subarray(0, offset).equals(portableHeader)
  )
    throw Error("Format kunci pemulihan tidak valid");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    passphraseKey(passphrase, buffer.subarray(offset, offset + 16)),
    buffer.subarray(offset + 16, offset + 28),
  );
  decipher.setAuthTag(buffer.subarray(offset + 28, offset + 44));
  return Buffer.concat([
    decipher.update(buffer.subarray(offset + 44)),
    decipher.final(),
  ]);
}
export async function backupKey(create = false) {
  const file = resolve(
    process.env.BACKUP_KEY_FILE ?? "private/keys/backup.key",
  );
  if (create) {
    await mkdir(dirname(file), { recursive: true });
    try {
      await installBackupKey(randomBytes(32), file);
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
  }
  const buffer = await readFile(file);
  if (buffer.subarray(0, windowsHeader.length).equals(windowsHeader)) {
    if (process.platform !== "win32")
      throw Error(
        "Kunci DPAPI memerlukan akun Windows asal; impor kunci pemulihan terlebih dahulu",
      );
    const key = windowsKey(buffer.subarray(windowsHeader.length), false);
    if (key.length !== 32) throw Error("Kunci backup harus tepat 32 byte");
    return key;
  }
  const key = buffer;
  if (key.length !== 32) throw Error("Kunci backup harus tepat 32 byte");
  // Migrate the existing key without changing the encryption key for older archives.
  if (process.platform === "win32") {
    const tmp = file + "." + randomUUID() + ".tmp";
    await writeFile(tmp, storedKey(key), { flag: "wx", mode: 0o600 });
    await rename(tmp, file);
  }
  return key;
}
export async function encryptFile(source, target, key) {
  const hash = createHash("sha256");
  let size = 0;
  const inspect = new Transform({
    transform(chunk, _encoding, callback) {
      hash.update(chunk);
      size += chunk.length;
      callback(null, chunk);
    },
  });
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  await writeFile(target, Buffer.concat([Buffer.from("MEDIS02\n"), iv]), {
    flag: "wx",
    mode: 0o600,
  });
  await pipeline(
    createReadStream(source),
    inspect,
    cipher,
    createWriteStream(target, { flags: "a" }),
  );
  const handle = await open(target, "a");
  try {
    await handle.write(cipher.getAuthTag());
  } finally {
    await handle.close();
  }
  return { sha256: hash.digest("hex"), size };
}
export async function decryptFile(source, target, key) {
  const size = (await stat(source)).size;
  if (size < 36) throw Error("Backup rusak");
  const handle = await open(source, "r");
  const head = Buffer.alloc(20),
    tag = Buffer.alloc(16);
  try {
    await handle.read(head, 0, 20, 0);
    await handle.read(tag, 0, 16, size - 16);
  } finally {
    await handle.close();
  }
  if (head.subarray(0, 8).toString() !== "MEDIS02\n")
    throw Error("Format enkripsi tidak dikenal");
  const decipher = createDecipheriv("aes-256-gcm", key, head.subarray(8));
  decipher.setAuthTag(tag);
  if (size === 36) {
    await writeFile(target, decipher.final(), { flag: "wx", mode: 0o600 });
    return;
  }
  await pipeline(
    createReadStream(source, { start: 20, end: size - 17 }),
    decipher,
    createWriteStream(target, { flags: "wx", mode: 0o600 }),
  );
}
export async function digest(file) {
  const hash = createHash("sha256");
  let size = 0;
  for await (const chunk of createReadStream(file)) {
    hash.update(chunk);
    size += chunk.length;
  }
  return { sha256: hash.digest("hex"), size };
}
export function storageKey(key) {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key)
  )
    throw Error("Nama lampiran backup tidak valid");
  return key;
}
