import "dotenv/config";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  backupKey,
  exportPortableKey,
  importPortableKey,
  installBackupKey,
} from "./backup-crypto.mjs";
const [action, destination] = process.argv.slice(2);
if (!["export", "import"].includes(action) || !destination)
  throw Error(
    "Gunakan skrip backup-key.ps1 -Action export/import -File lokasi",
  );
let input = "";
for await (const chunk of process.stdin) {
  input += chunk;
  if (input.length > 10000) throw Error("Input terlalu panjang");
}
const { passphrase } = JSON.parse(input);
if (action === "export") {
  const key = await backupKey();
  await writeFile(resolve(destination), exportPortableKey(key, passphrase), {
    flag: "wx",
    mode: 0o600,
  });
  console.log(
    "Kunci pemulihan terenkripsi berhasil diekspor; simpan terpisah dari arsip dan frasa sandinya.",
  );
} else {
  const key = importPortableKey(
    await readFile(resolve(destination)),
    passphrase,
  );
  // Existing installation keys are never overwritten by an import.
  await installBackupKey(
    key,
    process.env.BACKUP_KEY_FILE ?? "private/keys/backup.key",
  );
  console.log(
    "Kunci pemulihan diimpor untuk akun Windows ini; kunci lama tidak ditimpa.",
  );
}
