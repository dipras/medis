import "dotenv/config";
import { spawnSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { cacheNativeAi, nativeRoot } from "./cache-native-ai.mjs";
import { startLocalAi } from "./start-local-ai.mjs";
import { resolve } from "node:path";
try {
  const model = process.env.MEDIS_AI_MODEL ?? "qwen3:1.7b";
  if (!/^[a-zA-Z0-9_.-]+:[a-zA-Z0-9_.-]+$/.test(model) || /cloud/i.test(model))
    throw Error(
      "Gunakan nama model lokal dengan tag eksplisit. Model cloud ditolak.",
    );
  if (process.platform === "win32") {
    await cacheNativeAi();
    await startLocalAi();
    const result = spawnSync(
      resolve(nativeRoot, "ollama.exe"),
      ["pull", model],
      {
        windowsHide: true,
        stdio: "inherit",
        env: {
          ...process.env,
          OLLAMA_HOST: "127.0.0.1:11434",
          OLLAMA_MODELS: resolve("private/ai-models"),
          OLLAMA_NO_CLOUD: "1",
        },
      },
    );
    if (result.error || result.status !== 0)
      throw Error("Unduhan model lokal belum selesai.");
    await writeFile("private/ops/ai.native", "local-only\n");
    console.log(
      "Model CPU lokal siap. Gunakan docker-compose.ai.yml untuk API Docker.",
    );
    process.exit(0);
  }
  throw Error(
    "Penyiapan otomatis CPU ini untuk Windows. Pada sistem lain jalankan Ollama lokal dengan OLLAMA_NO_CLOUD=1, lalu set AI_OLLAMA_URL dan AI_MODEL pada API.",
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
