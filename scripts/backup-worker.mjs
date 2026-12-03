import "dotenv/config";
import {
  readFile,
  writeFile,
  mkdir,
  rename,
  readdir,
  unlink,
  open,
} from "node:fs/promises";
import { resolve } from "node:path";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
const root = resolve("private/ops"),
  requests = resolve(root, "requests");
await mkdir(requests, { recursive: true });
async function read(name, fallback) {
  try {
    return JSON.parse(await readFile(resolve(root, name), "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return fallback;
    throw e;
  }
}
const lock = resolve(root, "worker.lock");
try {
  const handle = await open(lock, "wx");
  await handle.writeFile(JSON.stringify({ pid: process.pid }));
  await handle.close();
} catch (e) {
  if (e.code !== "EEXIST") throw e;
  const existing = await read("worker.lock", {});
  try {
    process.kill(existing.pid, 0);
    process.exit(0);
  } catch (error) {
    if (error.code !== "ESRCH") throw error;
  }
  await unlink(lock);
  const handle = await open(lock, "wx");
  await handle.writeFile(JSON.stringify({ pid: process.pid }));
  await handle.close();
}
let state = await read("status.json", { history: [] }),
  running = false;
if (state.running) {
  state.history = [
    {
      ...state.running,
      status: "failed",
      completedAt: new Date().toISOString(),
      name: "Pencadangan terputus",
    },
    ...(state.history ?? []),
  ].slice(0, 50);
  state.running = null;
}
async function save() {
  const tmp = resolve(root, "status-" + randomUUID() + ".tmp");
  await writeFile(
    tmp,
    JSON.stringify({
      ...state,
      heartbeat: new Date().toISOString(),
      pid: process.pid,
    }),
  );
  await rename(tmp, resolve(root, "status.json"));
}
async function backup(job) {
  running = true;
  state.running = { id: job.id, startedAt: new Date().toISOString() };
  await save();
  const name = new Date().toISOString().replaceAll(":", "-") + "-" + job.id;
  const target = resolve("private/backups", name);
  const success = await new Promise((res) => {
    const child = spawn(process.execPath, ["scripts/backup.mjs", target], {
      cwd: process.cwd(),
      env: { ...process.env, BACKUP_STORAGE_MODE: "docker" },
      windowsHide: true,
      stdio: "ignore",
    });
    child.on("error", () => res(false));
    child.on("close", (code) => res(code === 0));
  });
  const result = {
    id: job.id,
    name,
    completedAt: new Date().toISOString(),
    status: success ? "completed" : "failed",
    encrypted: true,
  };
  if (success) {
    state.lastSuccess = result.completedAt;
    delete state.error;
  }
  state.lastAttempt = result.completedAt;
  state.history = [result, ...(state.history ?? [])].slice(0, 50);
  state.running = null;
  running = false;
  await save();
}
async function tick() {
  await save();
  if (running) return;
  const config = await read("config.json", {
    enabled: true,
    intervalHours: 24,
  });
  const names = (await readdir(requests)).filter((n) =>
    /^[0-9a-f-]{36}\.json$/.test(n),
  );
  if (names.length) {
    const id = names.sort()[0].slice(0, -5);
    await unlink(resolve(requests, id + ".json"));
    await backup({ id });
  } else if (
    config.enabled &&
    Date.now() - Date.parse(state.lastAttempt ?? "1970-01-01") >=
      Number(config.intervalHours) * 3600000
  )
    await backup({ id: randomUUID() });
}
const timer = setInterval(
  () =>
    tick().catch(async () => {
      state.error =
        "Layanan pencadangan gagal; periksa Docker dan penyimpanan lokal";
      await save();
    }),
  15000,
);
for (const event of ["SIGINT", "SIGTERM"])
  process.on(event, async () => {
    clearInterval(timer);
    await unlink(lock).catch(() => {});
    process.exit(0);
  });
await tick();
