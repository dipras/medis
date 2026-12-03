import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { INestApplication } from "@nestjs/common";
import { createApp } from "../src/main";
import { Database } from "../src/common/database";
import { accountLoginKey } from "../src/common/login-limits";
const tag = "DEMO-FLOW-" + randomUUID().slice(0, 8),
  origin = process.env.APP_ORIGIN!;
let app: INestApplication, db: Database, base: string, record: any, cbc: any;
const sessions: Record<string, any> = {},
  users: Record<string, any> = {};
async function login(username: string, password = process.env.DEMO_PASSWORD!) {
  return fetch(base + "/auth/login", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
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
  const result = await call(key, path, body, method);
  assert.ok(result.status < 300, JSON.stringify(result));
  return result.data;
}
async function saveSession(key: string, username: string) {
  const response = await login(username);
  assert.equal(response.status, 201);
  const data = await response.json();
  sessions[key] = {
    cookie: response.headers.get("set-cookie")!.split(";")[0],
    csrf: data.csrf,
  };
  users[key] = { ...data.user, username };
}
const live = () => ok("nurse", "/records/" + record.id);
before(async () => {
  assert.match(new URL(process.env.DATABASE_URL!).pathname, /_test$/);
  app = await createApp();
  await app.listen(0, "127.0.0.1");
  db = app.get(Database);
  base = (await app.getUrl()) + "/api";
  await saveSession("admin", "DEMO.admin");
  await saveSession("registration", "DEMO.registration");
  const catalog = await ok("admin", "/catalog");
  cbc = catalog.tests.find((t: any) => t.code === "DEMO-CBC" && t.active);
  for (const [key, _role, categories] of [
    ["nurse", "nurse", []],
    ["other", "nurse", []],
    ["doctor", "doctor", [cbc.categoryId]],
    ["empty", "doctor", []],
  ] as const) {
    const user = await ok("admin", "/users", {
      username: tag + key,
      name: tag + key,
      role: "admin",
      categories,
      password: process.env.DEMO_PASSWORD,
    });
    await saveSession(key, user.username);
  }
  const patient = await ok("registration", "/patients", {
    name: tag,
    birthDate: "1990-01-01",
    sex: "male",
  });
  record = await ok("registration", "/records", {
    patientId: patient.patient.id,
    examinedAt: new Date().toISOString(),
    assignedToId: users.other.id,
    referral: { type: "self" },
    testIds: [cbc.id],
    panelIds: [],
  });
});
after(async () => {
  if (app) await app.close();
});
test("Admin dapat mengganti perawat pada draf tanpa membaca hasil; penugasan dan revisi terlindungi", async () => {
  const original = await live();
  await db.testResult.update({
    where: { id: original.results[0].id },
    data: { reviewState: "returned" },
  });
  assert.equal((await call("admin", "/records/" + record.id)).status, 200);
  const list = await ok("admin", "/assignments/search", { q: record.number });
  assert.equal(list.total, 1);
  assert.ok(("patient" in list.items[0]) && !("results" in list.items[0]));
  const body = {
    revision: original.revision,
    assignedToId: users.nurse.id,
    reason: "DEMO pergantian jadwal",
  };
  assert.equal(
    (await call("nurse", `/records/${record.id}/assignment`, { ...body, revision: body.revision + 1 }, "PATCH"))
      .status,
    409,
  );
  assert.equal(
    (
      await call(
        "admin",
        `/records/${record.id}/assignment`,
        { ...body, assignedToId: randomUUID() },
        "PATCH",
      )
    ).status,
    400,
  );
  await ok("admin", `/records/${record.id}/assignment`, body, "PATCH");
  assert.equal(
    (await call("admin", `/records/${record.id}/assignment`, body, "PATCH"))
      .status,
    409,
  );
  const assigned = await live();
  assert.equal(assigned.assignedToId, users.nurse.id);
  assert.equal(assigned.results[0].reviewState, "returned");
  // Historical assignment notification belongs to this same-facility user.
  assert.equal((await ok("other", "/notifications")).total, 1);
  const notice = (await ok("nurse", "/notifications")).items[0];
  assert.equal(notice.kind, "assigned");
  assert.equal(
    (await call("other", `/notifications/${notice.id}/read`, {}, "PATCH"))
      .status,
    404,
  );
  await ok("nurse", `/notifications/${notice.id}/read`, {}, "PATCH");
  assert.equal((await ok("nurse", "/notifications")).unread, 0);
  assert.equal(
    (
      await db.auditEvent.findFirst({
        where: { action: "ASSIGNMENT_CHANGED", resourceId: record.id },
      })
    )?.userId,
    users.admin.id,
  );
});
test("Perawat input, dokter memberi catatan saat tinjauan, mengembalikan dengan alasan dan mengesahkan", async () => {
  let r = await live();
  const t = r.results[0];
  const payload = {
    revision: r.revision,
    source: "internal",
    performerId: r.organizationId,
    values: t.snapshot.parameters.map((p: any) =>
      p.key === "hb"
        ? { key: p.key, state: "available", number: 14 }
        : { key: p.key, state: "not_tested" },
    ),
  };
  assert.equal(
    (await call("doctor", `/records/${r.id}/results/${t.id}`, payload, "PATCH"))
      .status,
    200,
  );
  payload.revision = (await live()).revision;
  assert.equal(
    (await call("other", `/records/${r.id}/results/${t.id}`, payload, "PATCH"))
      .status,
    200,
  );
  payload.revision = (await live()).revision;
  await ok("nurse", `/records/${r.id}/results/${t.id}`, payload, "PATCH");
  r = await live();
  await ok("nurse", `/records/${r.id}/specimens`, {
    revision: r.revision,
    label: tag,
    type: t.snapshot.allowedSpecimens[0],
    collectedAt: "2026-10-08T09:00:00+07:00",
    receivedAt: "2026-10-08T09:05:00+07:00",
    collector: "DEMO perawat",
    condition: "DEMO baik",
    resultIds: [t.id],
  });
  r = await live();
  await ok("nurse", `/records/${r.id}/actions/submit`, {
    revision: r.revision,
  });
  const notice = (await ok("doctor", "/notifications")).items[0];
  assert.equal(notice.kind, "submitted");
  const specimen = await db.specimen.findFirstOrThrow({
    where: { recordId: r.id },
  });
  await db.specimen.update({
    where: { id: specimen.id },
    data: { receivedAt: null },
  });
  r = await live();
  assert.equal(
    (
      await call("doctor", `/records/${r.id}/results/${t.id}/review`, {
        revision: r.revision,
        outcome: "approved",
      })
    ).status,
    400,
  );
  await db.specimen.update({
    where: { id: specimen.id },
    data: { receivedAt: specimen.receivedAt },
  });
  assert.equal((await ok("empty", "/notifications")).total, 1);
  await db.user.update({
    where: { id: users.doctor.id },
    data: { categories: [] },
  });
  // Categories no longer hide a user's own notifications; ownership remains.
  assert.equal((await ok("doctor", "/notifications")).total, 1);
  assert.equal(
    (await call("doctor", `/notifications/${notice.id}/read`, {}, "PATCH"))
      .status,
    200,
  );
  await db.user.update({
    where: { id: users.doctor.id },
    data: { categories: [cbc.categoryId] },
  });
  r = await live();
  assert.equal(
    (
      await call("nurse", `/records/${r.id}/actions/finalize`, {
        revision: r.revision - 1,
      })
    ).status,
    409,
  );
  await ok("doctor", `/records/${r.id}/actions/return`, {
    revision: r.revision,
    reason: "DEMO periksa kembali hasil sebelum disahkan",
  });
  r = await live();
  assert.equal(r.results[0].reviewState, "returned");
  assert.equal(
    r.results[0].reviews[0].comment,
    "DEMO periksa kembali hasil sebelum disahkan",
  );
  assert.equal((await ok("nurse", "/notifications")).items[0].kind, "returned");
  await ok("nurse", `/records/${r.id}/actions/submit`, {
    revision: r.revision,
  });
  r = await live();
  await ok("doctor", `/records/${r.id}/results/${t.id}/review`, {
    revision: r.revision,
    outcome: "approved",
  });
  r = await live();
  await ok("doctor", `/records/${r.id}/notes`, {
    revision: r.revision,
    kind: "diagnosis",
    resultId: t.id,
    text: "DEMO diagnosis untuk pengujian alur",
    profession: "Dokter",
    source: "DEMO internal",
  });
  r = await live();
  assert.equal(r.status, "pending_review");
  assert.equal(r.results[0].reviewState, "approved");
  await ok("doctor", `/records/${r.id}/actions/finalize`, {
    revision: r.revision,
  });
  r = await live();
  assert.equal(r.status, "final");
  assert.equal(
    (await ok("nurse", "/notifications")).items[0].kind,
    "finalized",
  );
  const snapshot = (await ok("doctor", `/records/${r.id}/reports/1`)).snapshot;
  assert.ok(
    snapshot.interpretations.some(
      (n: any) => n.text === "DEMO diagnosis untuk pengujian alur",
    ),
  );
  assert.equal(
    (
      await call(
        "registration",
        `/records/${r.id}/assignment`,
        { revision: r.revision, assignedToId: users.other.id, reason: "DEMO" },
        "PATCH",
      )
    ).status,
    409,
  );
  assert.equal(
    (
      await call("doctor", `/records/${r.id}/notes`, {
        revision: r.revision,
        kind: "diagnosis",
        text: "DEMO",
        profession: "Dokter",
        source: "DEMO",
      })
    ).status,
    409,
  );
});
test("Pembatasan login memiliki jendela waktu, hitung mundur dan pemulihan admin yang diaudit", async () => {
  const key = accountLoginKey(users.nurse.username);
  await db.loginAttempt.upsert({
    where: { key },
    create: {
      key,
      count: 4,
      windowStartedAt: new Date(Date.now() - 16 * 60000),
    },
    update: {
      count: 4,
      blockedUntil: null,
      windowStartedAt: new Date(Date.now() - 16 * 60000),
    },
  });
  assert.equal((await login(users.nurse.username, "DEMO-salah")).status, 401);
  assert.equal(
    (await db.loginAttempt.findUniqueOrThrow({ where: { key } })).count,
    1,
  );
  for (let i = 0; i < 4; i++)
    assert.equal((await login(users.nurse.username, "DEMO-salah")).status, 401);
  const blocked = await login(users.nurse.username),
    data = await blocked.json();
  assert.equal(blocked.status, 401);
  assert.ok(data.retryAfterSeconds > 0 && data.retryAfterSeconds <= 900);
  assert.equal(
    (
      await call("doctor", `/users/${users.nurse.id}/unlock-login`, {
        reason: "",
      })
    ).status,
    400,
  );
  await ok("admin", `/users/${users.nurse.id}/unlock-login`, {
    reason: "DEMO pemulihan login",
    resetCurrentNetwork: false,
  });
  assert.equal((await login(users.nurse.username)).status, 201);
  assert.ok(
    await db.auditEvent.findFirst({
      where: { action: "LOGIN_UNLOCKED", resourceId: users.nurse.id },
    }),
  );
});
