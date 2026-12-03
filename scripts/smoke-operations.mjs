import "dotenv/config";
import assert from "node:assert/strict";
const origin = process.env.DOCKER_APP_ORIGIN ?? "http://localhost:8080";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(origin).hostname));
const base = origin + "/api";
const login = await fetch(base + "/auth/login", {
  method: "POST",
  headers: { Origin: origin, "Content-Type": "application/json" },
  body: JSON.stringify({
    username: "DEMO.admin",
    password: process.env.DEMO_PASSWORD,
  }),
  signal: AbortSignal.timeout(10000),
});
assert.equal(login.status, 201);
const session = await login.json(),
  cookie = login.headers.get("set-cookie").split(";")[0];
const headers = {
  Origin: origin,
  Cookie: cookie,
  "X-CSRF-Token": session.csrf,
  "Content-Type": "application/json",
};
try {
  assert.ok(!session.permissions.includes("verify"));
  const state = await fetch(base + "/operations", { headers });
  assert.equal(state.status, 200);
  const status = await state.json();
  assert.ok(status.workerOnline);
  assert.ok(status.scannerReady);
  const denied = await fetch(base + "/patients", { headers });
  assert.equal(denied.status, 403);
  const request = await fetch(base + "/operations/backup", {
    method: "POST",
    headers,
    body: "{}",
  });
  assert.equal(request.status, 201);
  const job = await request.json();
  let result;
  for (let i = 0; i < 30; i++) {
    const check = await fetch(base + "/operations", { headers });
    assert.equal(check.status, 200);
    result = (await check.json()).history.find((j) => j.id === job.id);
    if (result) break;
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  assert.equal(result?.status, "completed");
  assert.ok(result.encrypted);
  console.log(
    "Operasional lulus: admin tanpa hak medis, pemindai siap, worker aktif, backup dari antrean API berhasil terenkripsi.",
  );
} finally {
  assert.equal(
    (
      await fetch(base + "/auth/logout", {
        method: "POST",
        headers,
        body: "{}",
      })
    ).status,
    201,
  );
}
