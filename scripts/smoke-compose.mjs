import "dotenv/config";
import assert from "node:assert/strict";
const origin = process.env.DOCKER_APP_ORIGIN || "http://localhost:8080";
const url = new URL(origin);
assert.ok(
  ["localhost", "127.0.0.1"].includes(url.hostname),
  "Smoke test hanya untuk localhost",
);
const base = origin + "/api";
const health = await fetch(base + "/health");
assert.equal(health.status, 200);
const web = await fetch(origin);
assert.equal(web.status, 200);
assert.match(await web.text(), /LABORATORIUM MANDIRI/i);
const login = await fetch(base + "/auth/login", {
  method: "POST",
  headers: { Origin: origin, "Content-Type": "application/json" },
  body: JSON.stringify({
    username: "DEMO.admin",
    password: process.env.DEMO_PASSWORD,
  }),
});
assert.equal(login.status, 201);
const cookieHeader = login.headers.get("set-cookie");
assert.match(cookieHeader, /HttpOnly/i);
assert.match(cookieHeader, /SameSite=Strict/i);
if (url.protocol === "https:") assert.match(cookieHeader, /Secure/);
const cookie = cookieHeader.split(";")[0];
const session = await login.json();
const headers = {
  Origin: origin,
  Cookie: cookie,
  "X-CSRF-Token": session.csrf,
  "Content-Type": "application/json",
};
try {
  const denied = await fetch(base + "/records/search", {
    method: "POST",
    headers: {
      Origin: origin,
      Cookie: cookie,
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  assert.equal(denied.status, 403);
  const search = await fetch(base + "/records/search", {
    method: "POST",
    headers,
    body: "{}",
  });
  assert.equal(search.status, 201);
  const records = await search.json();
  assert.ok(Number.isInteger(records.total) && records.total >= 0);
  assert.ok(Array.isArray(records.items));
  if (process.env.SMOKE_REQUIRE_DEMO === "1") assert.ok(records.total > 0);
  const pdfChecked = records.items.length > 0;
  if (pdfChecked) {
    const pdf = await fetch(base + "/records/" + records.items[0].id + "/pdf", {
      headers: { Cookie: cookie },
    });
    assert.equal(pdf.status, 200);
    assert.equal(
      Buffer.from(await pdf.arrayBuffer())
        .subarray(0, 5)
        .toString(),
      "%PDF-",
    );
  } else {
    assert.equal(records.total, 0);
    const summary = await (await fetch(base + "/summary", { headers })).json();
    for (const key of ["draft", "pending", "final"])
      assert.equal(summary[key], 0);
    const missing = await fetch(
      base + "/records/00000000-0000-4000-8000-000000000000/pdf",
      { headers },
    );
    assert.equal(missing.status, 404);
    console.log(
      "Database pemeriksaan kosong terverifikasi; ekspor PDF dengan data tidak dijalankan pada database utama.",
    );
  }
  const json = await fetch(base + "/docs-json");
  if (url.protocol === "https:") {
    assert.equal(json.status, 404);
    console.log(
      "Compose HTTPS lulus: sertifikat, cookie Secure, CSRF, pencarian, Swagger nonaktif. PDF dengan data: " +
        pdfChecked,
    );
  } else {
    assert.equal(json.status, 200);
    const api = await json.json();
    assert.ok(api.components.schemas.Patient);
    assert.ok(api.components.schemas.RecordSearch.properties.testId);
    assert.ok(
      api.paths["/api/history/{id}"].get.parameters.some(
        (p) => p.in === "query" && p.name === "testId",
      ),
    );
    console.log(
      "Compose lokal lulus: web, health PostgreSQL, login Argon2/cookie, CSRF, pencarian dan OpenAPI. PDF dengan data: " +
        pdfChecked,
    );
  }
} finally {
  const logout = await fetch(base + "/auth/logout", {
    method: "POST",
    headers,
  });
  assert.equal(logout.status, 201);
  const revoked = await fetch(base + "/auth/me", {
    headers: { Cookie: cookie },
  });
  assert.equal(revoked.status, 401);
}
