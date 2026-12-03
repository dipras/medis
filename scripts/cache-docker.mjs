import { readFile, writeFile, mkdir, copyFile, access } from "node:fs/promises";
import { resolve, join, dirname } from "node:path";
import { homedir } from "node:os";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
const root = resolve(".build-cache");
const source =
  process.env.npm_config_cache ??
  (process.platform === "win32"
    ? join(homedir(), "AppData", "Local", "npm-cache")
    : join(homedir(), ".npm"));
const lock = JSON.parse(await readFile("package-lock.json", "utf8"));
const eligible = Object.entries(lock.packages).filter(
  ([name, p]) =>
    name &&
    p.integrity &&
    (!p.os || p.os.includes("linux")) &&
    (!p.cpu || p.cpu.includes("x64")),
);
async function fetchBuffer(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(60000) });
      if (!response.ok) throw Error("HTTP " + response.status);
      return Buffer.from(await response.arrayBuffer());
    } catch (e) {
      if (attempt === 2) throw e;
    }
  }
}
let downloaded = 0;
for (const [, p] of eligible) {
  const [algo, b64] = p.integrity.split("-");
  const digest = Buffer.from(b64, "base64").toString("hex");
  const relative = join(
    "_cacache",
    "content-v2",
    algo,
    digest.slice(0, 2),
    digest.slice(2, 4),
    digest.slice(4),
  );
  const target = join(root, "npm", relative);
  await mkdir(dirname(target), { recursive: true });
  try {
    await access(join(source, relative));
    await copyFile(join(source, relative), target);
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
    if (!p.resolved?.startsWith("https://registry.npmjs.org/"))
      throw Error("Tarball hanya dari registry npm resmi");
    const buffer = await fetchBuffer(p.resolved);
    if (createHash(algo).update(buffer).digest("base64") !== b64)
      throw Error("Integrity tarball tidak cocok");
    await writeFile(target, buffer);
    downloaded++;
  }
}
const version = JSON.parse(
  await readFile("node_modules/@prisma/engines-version/package.json", "utf8"),
).version;
const hash = version.match(/[a-f0-9]{40}$/)?.[0];
if (!hash) throw Error("Hash engine Prisma tidak ditemukan");
const engineUrl =
  "https://binaries.prisma.sh/all_commits/" +
  hash +
  "/debian-openssl-3.0.x/schema-engine.gz";
const gz = await fetchBuffer(engineUrl);
const checksum = (await fetchBuffer(engineUrl + ".sha256"))
  .toString()
  .trim()
  .split(/\s+/)[0];
if (createHash("sha256").update(gz).digest("hex") !== checksum)
  throw Error("Checksum engine tidak cocok");
await writeFile(join(root, "schema-engine"), gunzipSync(gz));
console.log(
  "Cache Linux x64 siap: " +
    eligible.length +
    " paket; " +
    downloaded +
    " tarball tambahan diunduh. Engine diverifikasi SHA-256.",
);
