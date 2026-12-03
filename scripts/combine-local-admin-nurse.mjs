import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
// Explicit account conversion through the protected API. Credentials stay on stdin.
const origin = "http://localhost:8080",
  base = origin + "/api";
const credentials = JSON.parse(readFileSync(0, "utf8"));
assert.equal(credentials.username, "admin");
assert.equal(typeof credentials.password, "string");
let session, headers;
async function login() {
  const response = await fetch(base + "/auth/login", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify(credentials),
  });
  assert.equal(
    response.status,
    201,
    "Login administrator lokal harus berhasil",
  );
  session = await response.json();
  headers = {
    Origin: origin,
    Cookie: response.headers.get("set-cookie").split(";")[0],
    "X-CSRF-Token": session.csrf,
    "Content-Type": "application/json",
  };
}
await login();
try {
  assert.equal(session.user.role, "admin");
  if (session.user.role !== "admin") {
    const changed = await fetch(base + "/users/" + session.user.id, {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        active: true,
        role: "admin",
        categories: session.user.categories,
      }),
    });
    assert.equal(
      changed.status,
      200,
      "Perubahan peran gabungan harus berhasil",
    );
    assert.equal(
      (await fetch(base + "/auth/me", { headers })).status,
      401,
      "Sesi lama harus dicabut",
    );
    await login();
  }
  assert.equal(session.user.role, "admin");
  for (const permission of [
    "users.manage",
    "catalog.write",
    "audit.read",
    "record.assign",
    "medical.read",
    "patient.write",
    "record.create",
    "result.enter",
    "catalog.examinations.write",
  ])
    assert.ok(session.permissions.includes(permission));
  for (const permission of [
    "verify",
    "diagnosis.write",
    "recommendation.write",
    "critical.approve",
  ])
    assert.ok(session.permissions.includes(permission));
  for (const path of ["/users", "/summary", "/catalog", "/notifications"])
    assert.equal((await fetch(base + path, { headers })).status, 200);
  const users = await (await fetch(base + "/users", { headers })).json();
  const nurse = users.find((user) => user.username === "admin 2");
  assert.ok(nurse, "Akun perawat lokal harus tersedia");
  assert.ok(["admin"].includes(nurse.role));
  if (nurse.role !== "admin") {
    const changed = await fetch(base + "/users/" + nurse.id, {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        active: nurse.active,
        role: "admin",
        categories: nurse.categories,
      }),
    });
    assert.equal(
      changed.status,
      200,
      "Akun perawat memakai role yang sama dengan admin",
    );
  }
  const staff = await (await fetch(base + "/staff", { headers })).json();
  assert.ok(
    staff.some((user) => user.id === session.user.id && user.role === "admin"),
  );
  console.log(
    "Akun lokal memakai satu role Administrator dengan seluruh modul dan kewenangan klinis.",
  );
} finally {
  const response = await fetch(base + "/auth/logout", {
    method: "POST",
    headers,
    body: "{}",
  });
  assert.ok([201, 401].includes(response.status));
}
