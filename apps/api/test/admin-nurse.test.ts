import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { INestApplication } from "@nestjs/common";
import { createApp } from "../src/main";
import { permissions } from "../src/common/security";
const tag = "DEMO-ADMIN-NURSE-" + randomUUID().slice(0, 8),
  origin = process.env.APP_ORIGIN!;
let app: INestApplication, base: string, user: any, record: any, cbc: any;
const sessions: Record<string, any> = {};
async function login(key: string, username = "DEMO." + key) {
  const response = await fetch(base + "/auth/login", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ username, password: process.env.DEMO_PASSWORD }),
  });
  assert.equal(response.status, 201);
  sessions[key] = {
    ...(await response.json()),
    cookie: response.headers.get("set-cookie")!.split(";")[0],
  };
}
async function call(
  key: string,
  path: string,
  body?: any,
  method = body === undefined ? "GET" : "POST",
) {
  const response = await fetch(base + path, {
    method,
    headers: {
      Origin: origin,
      Cookie: sessions[key].cookie,
      "X-CSRF-Token": sessions[key].csrf,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, data: await response.json() };
}
async function ok(key: string, path: string, body?: any, method?: string) {
  const response = await call(key, path, body, method);
  assert.ok(response.status < 300, JSON.stringify(response));
  return response.data;
}
const live = () => ok("combined", "/records/" + record.id);
before(async () => {
  assert.match(new URL(process.env.DATABASE_URL!).pathname, /_test$/);
  app = await createApp();
  await app.listen(0, "127.0.0.1");
  base = (await app.getUrl()) + "/api";
  for (const key of ["admin", "registration", "nurse", "doctor"])
    await login(key);
  user = await ok("admin", "/users", {
    username: tag,
    name: tag,
    role: "admin",
    categories: [],
    password: process.env.DEMO_PASSWORD,
  });
  await login("combined", user.username);
  cbc = (await ok("admin", "/catalog")).tests.find(
    (t: any) => t.code === "DEMO-CBC" && t.active,
  );
});
after(async () => {
  if (app) await app.close();
});
test("Admin menggabungkan perannya dengan perawat, sesi lama dicabut dan akses admin tetap terjaga", async () => {
  assert.deepEqual(
    new Set(sessions.combined.permissions),
    new Set(permissions.admin),
  );
  await ok(
    "combined",
    "/users/" + user.id,
    { active: true, role: "admin", categories: [] },
    "PATCH",
  );
  assert.equal((await call("combined", "/auth/me")).status, 401);
  await login("combined", user.username);
  assert.equal(sessions.combined.user.role, "admin");
  assert.equal((await call("combined", "/users")).status, 200);
  assert.equal((await call("combined", "/audit")).status, 200);
  assert.ok(
    (await ok("combined", "/staff")).some(
      (s: any) => s.id === user.id && s.role === "admin",
    ),
  );
  const roles = await ok("combined", "/roles");
  assert.equal(roles.length, 1);
  for (const body of [
    { active: false, role: "admin", categories: [] },
    { active: true, role: "nurse", categories: [] },
  ])
    assert.equal(
      (await call("combined", "/users/" + user.id, body, "PATCH")).status,
      400,
    );
  for (const permission of ["verify", "diagnosis.write", "critical.approve"])
    assert.ok(sessions.combined.permissions.includes(permission));
  assert.ok(permissions.admin.includes("medical.read"));
  const organization = await ok("combined", "/catalog/organizations", {
    name: tag,
    kind: "referrer",
  });
  assert.ok(organization.id);
});
test("Administrator membuat penugasan sendiri atau akun lain dan mengisi spesimen/hasil", async () => {
  const patient = (
    await ok("combined", "/patients", {
      name: tag,
      birthDate: "1990-01-01",
      sex: "male",
    })
  ).patient;
  const payload = {
    patientId: patient.id,
    assignedToId: user.id,
    examinedAt: new Date().toISOString(),
    referral: { type: "self" },
    testIds: [cbc.id],
  };
  assert.equal(
    (
      await call("combined", "/records", {
        ...payload,
        assignedToId: sessions.nurse.user.id,
      })
    ).status,
    201,
  );
  record = await ok("combined", "/records", payload);
  const other = await ok("registration", "/records", {
    ...payload,
    assignedToId: sessions.nurse.user.id,
  });
  let r = await ok("combined", "/records/" + other.id);
  assert.equal(
    (
      await call(
        "combined",
        `/records/${r.id}/results/${r.results[0].id}`,
        {
          revision: r.revision,
          source: "internal",
          performerId: r.organizationId,
          values: r.results[0].snapshot.parameters.map((p: any) => ({
            key: p.key,
            state: "not_tested",
          })),
        },
        "PATCH",
      )
    ).status,
    200,
  );
  const summary = await ok("combined", "/summary");
  assert.deepEqual(summary, await ok("admin", "/summary"));
  assert.ok(summary.draft >= 3);
  r = await live();
  const t = r.results[0];
  await ok(
    "combined",
    `/records/${r.id}/results/${t.id}`,
    {
      revision: r.revision,
      source: "internal",
      performerId: r.organizationId,
      values: t.snapshot.parameters.map((p: any) =>
        p.key === "hb"
          ? { key: p.key, state: "available", number: 14 }
          : { key: p.key, state: "not_tested" },
      ),
    },
    "PATCH",
  );
  r = await live();
  await ok("combined", `/records/${r.id}/specimens`, {
    revision: r.revision,
    label: tag,
    type: t.snapshot.allowedSpecimens[0],
    collectedAt: "2026-10-09T09:00:00+07:00",
    receivedAt: "2026-10-09T09:05:00+07:00",
    collector: tag,
    condition: "DEMO baik",
    resultIds: [t.id],
  });
  r = await live();
  await ok("combined", `/records/${r.id}/actions/submit`, {
    revision: r.revision,
  });
  assert.equal((await ok("combined", "/summary")).pending, summary.pending + 1);
});
test("Administrator menilai dan menulis diagnosis; pengembalian, konflik versi dan finalisasi terlindungi", async () => {
  let r = await live(),
    t = r.results[0];
  assert.equal(
    (
      await call("combined", `/records/${r.id}/results/${t.id}/review`, {
        revision: r.revision,
        outcome: "approved",
      })
    ).status,
    201,
  );
  r = await live();
  assert.equal(
    (
      await call("combined", `/records/${r.id}/notes`, {
        revision: r.revision,
        kind: "diagnosis",
        text: tag,
        profession: "Dokter",
        source: "DEMO",
      })
    ).status,
    201,
  );
  r = await live();
  assert.equal(
    (
      await call("combined", `/records/${r.id}/actions/finalize`, {
        revision: r.revision - 1,
      })
    ).status,
    409,
  );
  await ok("doctor", `/records/${r.id}/actions/return`, {
    revision: r.revision,
    reason: "DEMO periksa ulang",
  });
  assert.ok(
    (await ok("combined", "/notifications")).items.some(
      (n: any) => n.kind === "returned" && n.record.id === r.id,
    ),
  );
  assert.equal((await ok("combined", "/records/search", { q: r.number, reviewState: "returned" })).total, 1);
  r = await live();
  await ok("combined", `/records/${r.id}/actions/submit`, {
    revision: r.revision,
  });
  r = await live();
  t = r.results[0];
  await ok("doctor", `/records/${r.id}/results/${t.id}/review`, {
    revision: r.revision,
    outcome: "approved",
  });
  r = await live();
  await ok("doctor", `/records/${r.id}/actions/finalize`, {
    revision: r.revision,
  });
  assert.equal((await live()).status, "final");
});
