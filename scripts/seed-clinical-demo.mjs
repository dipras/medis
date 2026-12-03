import "dotenv/config";
import assert from "node:assert/strict";
const origin = process.env.DOCKER_APP_ORIGIN ?? "http://localhost:8080";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(origin).hostname));
assert.notEqual(process.env.NODE_ENV, "production");
assert.ok(
  process.env.DEMO_PASSWORD?.length >= 12,
  "Atur DEMO_PASSWORD lokal minimal 12 karakter",
);
const response = await fetch(origin + "/api/auth/login", {
  method: "POST",
  headers: { Origin: origin, "Content-Type": "application/json" },
  body: JSON.stringify({
    username: "DEMO.admin",
    password: process.env.DEMO_PASSWORD,
  }),
});
assert.equal(response.status, 201);
const session = await response.json();
const headers = {
  Origin: origin,
  Cookie: response.headers.get("set-cookie").split(";")[0],
  "X-CSRF-Token": session.csrf,
  "Content-Type": "application/json",
};
const call = async (path, body) => {
  const result = await fetch(origin + "/api" + path, {
    headers,
    method: body === undefined ? "GET" : "POST",
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  assert.ok(result.ok, "Gagal menambahkan akun DEMO: " + result.status);
  return result.json();
};
try {
  const users = await call("/users");
  for (const [role, name] of [
    ["doctor", "Dokter"],
    ["nurse", "Perawat"],
  ]) {
    const username = "DEMO." + role,
      existing = users.find((u) => u.username === username);
    if (existing) {
      assert.equal(
        existing.role,
        "admin",
        "Akun sudah ada dengan peran berbeda; tidak diubah otomatis",
      );
      continue;
    }
    await call("/users", {
      username,
      name: name + " - DEMO",
      password: process.env.DEMO_PASSWORD,
      role: "admin",
      categories: [],
    });
  }
  console.log(
    "Akun DEMO.doctor dan DEMO.nurse tersedia; akun/kata sandi/lingkup yang sudah ada tidak diubah.",
  );
} finally {
  await call("/auth/logout", {});
}
