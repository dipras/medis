import { spawn } from "node:child_process";
import { mkdir, open, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
export async function startLocalAi() {
  const root = resolve(".build-cache/ollama-native"),
    modelDir = resolve("private/ai-models");
  await readFile(resolve(root, "ready.json"));
  await mkdir(modelDir, { recursive: true });
  await mkdir("private/ops", { recursive: true });
  try {
    const response = await fetch("http://127.0.0.1:11434/api/tags", {
      signal: AbortSignal.timeout(1500),
    });
    if (response.ok) return;
  } catch {}
  const log = await open("private/ops/ai-runtime.log", "a");
  try {
    const child = spawn(resolve(root, "ollama.exe"), ["serve"], {
      cwd: root,
      env: {
        ...process.env,
        OLLAMA_HOST: "127.0.0.1:11434",
        OLLAMA_MODELS: modelDir,
        OLLAMA_NO_CLOUD: "1",
        OLLAMA_NUM_PARALLEL: "1",
        OLLAMA_MAX_LOADED_MODELS: "1",
        OLLAMA_KEEP_ALIVE: "0",
      },
      windowsHide: true,
      detached: true,
      stdio: ["ignore", log.fd, log.fd],
    });
    await new Promise((res, rej) => {
      child.once("spawn", res);
      child.once("error", rej);
    });
    await writeFile("private/ops/ai-runtime.pid", String(child.pid));
    child.unref();
  } finally {
    await log.close();
  }
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      if (
        (
          await fetch("http://127.0.0.1:11434/api/tags", {
            signal: AbortSignal.timeout(1000),
          })
        ).ok
      )
        return;
    } catch {}
    await new Promise((res) => setTimeout(res, 500));
  }
  throw Error("Runtime CPU belum siap. Periksa private/ops/ai-runtime.log.");
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  startLocalAi().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
