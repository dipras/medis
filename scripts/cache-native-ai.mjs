import { createHash } from "node:crypto";
import { inflateRawSync, crc32 } from "node:zlib";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, dirname, sep } from "node:path";
export const nativeVersion = "0.40.16";
export const nativeRoot = resolve(".build-cache/ollama-native");
const release =
  "https://github.com/ollama/ollama/releases/download/v" +
  nativeVersion +
  "/ollama-windows-amd64.zip";
const sha = (data) => createHash("sha256").update(data).digest("hex");
export async function cacheNativeAi() {
  await mkdir(nativeRoot, { recursive: true });
  try {
    const manifest = JSON.parse(
      await readFile(resolve(nativeRoot, "ready.json"), "utf8"),
    );
    if (manifest.version === nativeVersion) {
      let valid = true;
      for (const file of manifest.files) {
        const target = resolve(nativeRoot, file.name);
        if (
          !target.startsWith(nativeRoot + sep) ||
          sha(await readFile(target)) !== file.sha256
        ) {
          valid = false;
          break;
        }
      }
      if (valid && manifest.files.some((f) => f.name === "ollama.exe")) return;
    }
  } catch {}
  // Download only CPU components from the official, version-pinned ZIP over TLS.
  const head = await fetch(release, {
    method: "HEAD",
    signal: AbortSignal.timeout(30000),
  });
  if (!head.ok) throw Error("Metadata runtime gagal: HTTP " + head.status);
  const size = Number(head.headers.get("content-length"));
  if (!Number.isSafeInteger(size) || size < 131072 || size > 4 * 1024 ** 3)
    throw Error("Ukuran arsip runtime tidak valid.");
  async function range(start, end) {
    const response = await fetch(head.url, {
      headers: { Range: "bytes=" + start + "-" + end },
      signal: AbortSignal.timeout(120000),
    });
    if (response.status !== 206) {
      await response.body?.cancel();
      throw Error("Server unduhan harus mendukung HTTP Range.");
    }
    const data = Buffer.from(await response.arrayBuffer());
    if (data.length !== end - start + 1)
      throw Error("Potongan unduhan tidak lengkap.");
    return data;
  }
  const tail = await range(size - 131072, size - 1),
    eocd = tail.lastIndexOf(Buffer.from([80, 75, 5, 6]));
  if (eocd < 0 || tail.readUInt16LE(eocd + 4) || tail.readUInt16LE(eocd + 6))
    throw Error("Direktori ZIP tidak didukung.");
  const directoryStart = tail.readUInt32LE(eocd + 16),
    directorySize = tail.readUInt32LE(eocd + 12);
  if (directorySize > 2 * 1024 ** 2 || directoryStart + directorySize > size)
    throw Error("Direktori ZIP terlalu besar.");
  const directory = await range(
      directoryStart,
      directoryStart + directorySize - 1,
    ),
    selected = [];
  for (let i = 0; i < directory.length; ) {
    if (directory.readUInt32LE(i) !== 0x02014b50)
      throw Error("Direktori ZIP tidak valid.");
    const nameLength = directory.readUInt16LE(i + 28),
      extra = directory.readUInt16LE(i + 30),
      comment = directory.readUInt16LE(i + 32);
    const name = directory
      .subarray(i + 46, i + 46 + nameLength)
      .toString("utf8");
    const allowed =
      name === "ollama.exe" ||
      (/^lib\/ollama\/[a-zA-Z0-9_.+-]+\.(dll|exe)$/.test(name) &&
        !/cuda|vulkan|rocm|hip|mlx|sycl/i.test(name));
    if (allowed)
      selected.push({
        name,
        compressed: directory.readUInt32LE(i + 20),
        size: directory.readUInt32LE(i + 24),
        crc: directory.readUInt32LE(i + 16),
        method: directory.readUInt16LE(i + 10),
        flags: directory.readUInt16LE(i + 8),
        offset: directory.readUInt32LE(i + 42),
      });
    i += 46 + nameLength + extra + comment;
  }
  if (!selected.some((e) => e.name === "ollama.exe"))
    throw Error("Binary CPU tidak ditemukan.");
  console.log(
    "Mengunduh komponen CPU Windows Ollama " +
      nativeVersion +
      " ke drive proyek.",
  );
  const files = [];
  for (const entry of selected) {
    if (
      entry.flags & 1 ||
      entry.size > 200 * 1024 ** 2 ||
      entry.compressed > 100 * 1024 ** 2 ||
      ![0, 8].includes(entry.method)
    )
      throw Error("Entri ZIP tidak didukung.");
    const header = await range(entry.offset, entry.offset + 29);
    if (header.readUInt32LE(0) !== 0x04034b50)
      throw Error("Header berkas ZIP tidak valid.");
    const start =
      entry.offset + 30 + header.readUInt16LE(26) + header.readUInt16LE(28);
    const compressed = Buffer.alloc(entry.compressed),
      chunkSize = 1024 * 1024;
    let next = 0;
    await Promise.all(
      Array.from({ length: 8 }, async () => {
        while (next < entry.compressed) {
          const offset = next;
          next += chunkSize;
          const length = Math.min(chunkSize, entry.compressed - offset);
          const data = await range(start + offset, start + offset + length - 1);
          data.copy(compressed, offset);
        }
      }),
    );
    const output =
      entry.method === 8
        ? inflateRawSync(compressed, { maxOutputLength: entry.size + 1 })
        : compressed;
    if (output.length !== entry.size || crc32(output) !== entry.crc)
      throw Error("Integritas komponen runtime gagal.");
    const target = resolve(nativeRoot, entry.name);
    if (!target.startsWith(nativeRoot + sep))
      throw Error("Target runtime di luar folder proyek.");
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, output);
    files.push({ name: entry.name, sha256: sha(output) });
    console.log("Komponen CPU siap: " + entry.name);
  }
  await writeFile(
    resolve(nativeRoot, "ready.json"),
    JSON.stringify({ version: nativeVersion, release, files }, null, 2),
  );
}
