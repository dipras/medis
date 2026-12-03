import { readFileSync } from "node:fs";
import https from "node:https";
await new Promise((resolve, reject) => {
  const request = https.get(
    "https://localhost:8443/api/health",
    {
      ca: readFileSync("private/medis-local-root.crt"),
      timeout: 10000,
    },
    (response) => {
      response.resume();
      response.on("end", () =>
        response.statusCode === 200
          ? resolve()
          : reject(Error("Layanan HTTPS tidak sehat")),
      );
      response.on("error", reject);
    },
  );
  request.on("timeout", () =>
    request.destroy(Error("Layanan HTTPS melewati batas waktu")),
  );
  request.on("error", reject);
});
