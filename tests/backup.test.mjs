import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import {
  encryptFile,
  decryptFile,
  storageKey,
  backupKey,
  exportPortableKey,
  importPortableKey,
  installBackupKey,
} from "../scripts/backup-crypto.mjs";
test("AES-GCM: pemulihan identik, berkas kosong, kunci salah, manipulasi dan lintasan", async () => {
  const root = resolve("private/crypto-tests");
  await mkdir(root, { recursive: true });
  const work = await mkdtemp(resolve(root, "run-")),
    key = randomBytes(32);
  try {
    for (const [n, buffer] of [
      Buffer.alloc(0),
      randomBytes(1024 * 1024),
    ].entries()) {
      const plain = resolve(work, "plain-" + n),
        encrypted = resolve(work, "encrypted-" + n),
        restored = resolve(work, "restored-" + n);
      await writeFile(plain, buffer);
      await encryptFile(plain, encrypted, key);
      await decryptFile(encrypted, restored, key);
      assert.deepEqual(await readFile(restored), buffer);
      await assert.rejects(
        decryptFile(encrypted, resolve(work, "wrong-" + n), randomBytes(32)),
      );
      const altered = await readFile(encrypted);
      altered[altered.length - 1] ^= 1;
      const tampered = resolve(work, "tampered-" + n);
      await writeFile(tampered, altered);
      await assert.rejects(
        decryptFile(tampered, resolve(work, "bad-" + n), key),
      );
    }
    assert.throws(() => storageKey("../../.env"));
  } finally {
    if (!work.startsWith(root + "\\") && !work.startsWith(root + "/"))
      throw Error("Unsafe cleanup");
    await rm(work, { recursive: true, force: true });
  }
});
test("Kunci: migrasi aman tanpa rotasi, DPAPI dan pemulihan berfrasa sandi", async () => {
  const root = resolve("private/crypto-tests");
  await mkdir(root, { recursive: true });
  const work = await mkdtemp(resolve(root, "key-"));
  const previous = process.env.BACKUP_KEY_FILE;
  try {
    const file = resolve(work, "old.key"),
      key = randomBytes(32);
    process.env.BACKUP_KEY_FILE = file;
    await writeFile(file, key);
    assert.deepEqual(await backupKey(), key);
    assert.deepEqual(await backupKey(), key);
    const stored = await readFile(file);
    if (process.platform === "win32") {
      assert.ok(
        stored.subarray(0, 16).toString().startsWith("MEDISKEY01-DPAPI"),
      );
      assert.notDeepEqual(stored, key);
    }
    const passphrase = "DEMO pemulihan kunci panjang";
    const exported = exportPortableKey(key, passphrase);
    assert.deepEqual(importPortableKey(exported, passphrase), key);
    assert.throws(() => importPortableKey(exported, "DEMO frasa yang berbeda"));
    exported[exported.length - 1] ^= 1;
    assert.throws(() => importPortableKey(exported, passphrase));
    await assert.rejects(installBackupKey(randomBytes(32), file), {
      code: "EEXIST",
    });
    assert.deepEqual(await backupKey(), key);
    process.env.BACKUP_KEY_FILE = resolve(work, "new.key");
    const fresh = await backupKey(true);
    assert.equal(fresh.length, 32);
    assert.deepEqual(await backupKey(), fresh);
    const exportedFile = resolve(work, "recovery.key");
    const run = (action, keyFile, phrase = passphrase) =>
      spawnSync(
        process.execPath,
        ["scripts/backup-key.mjs", action, exportedFile],
        {
          env: { ...process.env, BACKUP_KEY_FILE: keyFile },
          input: JSON.stringify({ passphrase: phrase }),
          encoding: "utf8",
          windowsHide: true,
        },
      );
    assert.equal(run("export", file).status, 0);
    assert.notEqual(run("export", file).status, 0);
    const importedFile = resolve(work, "imported.key");
    assert.notEqual(
      run("import", importedFile, "DEMO frasa sandi salah").status,
      0,
    );
    assert.equal(run("import", importedFile).status, 0);
    process.env.BACKUP_KEY_FILE = importedFile;
    assert.deepEqual(await backupKey(), key);
    assert.notEqual(run("import", importedFile).status, 0);
  } finally {
    if (previous === undefined) delete process.env.BACKUP_KEY_FILE;
    else process.env.BACKUP_KEY_FILE = previous;
    if (!work.startsWith(root + "\\") && !work.startsWith(root + "/"))
      throw Error("Unsafe cleanup");
    await rm(work, { recursive: true, force: true });
  }
});
