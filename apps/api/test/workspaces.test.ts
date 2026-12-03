import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { INestApplication } from "@nestjs/common";
import { createApp } from "../src/main";
import { Database } from "../src/common/database";

const tag = "DEMO-WORKSPACE-" + randomUUID().slice(0, 8);
const origin = process.env.APP_ORIGIN!;
let app: INestApplication,
  db: Database,
  base: string,
  nurse: any,
  definition: any;
const sessions: Record<string, any> = {},
  records: Record<string, any> = {};
async function login(key: string, username = "DEMO." + key) {
  const response = await fetch(base + "/auth/login", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ username, password: process.env.DEMO_PASSWORD }),
  });
  assert.equal(response.status, 201);
  const data = await response.json();
  sessions[key] = {
    cookie: response.headers.get("set-cookie")!.split(";")[0],
    csrf: data.csrf,
  };
}
async function call(key: string, path: string, body?: any) {
  const response = await fetch(base + path, {
    method: body === undefined ? "GET" : "POST",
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
async function ok(key: string, path: string, body?: any) {
  const response = await call(key, path, body);
  assert.ok(response.status < 300, JSON.stringify(response));
  return response.data;
}
before(async () => {
  assert.match(new URL(process.env.DATABASE_URL!).pathname, /_test$/);
  app = await createApp();
  await app.listen(0, "127.0.0.1");
  db = app.get(Database);
  base = (await app.getUrl()) + "/api";
  await login("admin");
  await login("registration");
  const catalog = await ok("admin", "/catalog");
  const cbc = catalog.tests.find(
    (t: any) => t.name === "Darah lengkap - DEMO" && t.active,
  );
  const hidden = catalog.tests.find(
    (t: any) => t.name === "Urinalisis lengkap - DEMO" && t.active,
  );
  const category = await db.category.create({
    data: { code: tag, name: tag, group: "laboratory" },
  });
  definition = await db.testDefinition.create({
    data: {
      code: tag,
      name: tag,
      categoryId: category.id,
      parameters: cbc.parameters,
      allowedSpecimens: cbc.allowedSpecimens,
      method: cbc.method,
      instrument: cbc.instrument,
    },
  });
  for (const [key, _role, categories] of [
    ["doctor", "doctor", [category.id]],
    ["empty", "doctor", []],
    ["nurse", "nurse", []],
    ["otherNurse", "nurse", []],
  ] as const) {
    const user = await ok("admin", "/users", {
      username: tag + key,
      name: tag + key,
      role: "admin",
      categories,
      password: process.env.DEMO_PASSWORD,
    });
    if (key === "nurse") nurse = user;
    sessions[key] = { user };
    await login(key, user.username);
    sessions[key].user = user;
  }
  const patient = (
    await ok("registration", "/patients", {
      name: tag,
      birthDate: "1990-01-01",
      sex: "female",
    })
  ).patient;
  for (const key of [
    "draft",
    "returned",
    "pending",
    "final",
    "amended",
    "other",
    "outside",
  ]) {
    const record = await ok("registration", "/records", {
      patientId: patient.id,
      assignedToId: key === "other" ? sessions.otherNurse.user.id : nurse.id,
      examinedAt: "2026-10-08T10:00:00+07:00",
      testIds: [
        definition.id,
        ...(["draft", "returned"].includes(key) ? [hidden.id] : []),
      ],
      referral: { type: "self" },
    });
    records[key] = await ok("nurse", "/records/" + record.id);
    if (["pending", "final", "amended"].includes(key))
      await db.examinationRecord.update({
        where: { id: record.id },
        data: { status: key === "pending" ? "pending_review" : key },
      });
  }
  // A returned test outside the doctor's category must not increase that doctor's count.
  await db.testResult.update({
    where: {
      id: records.returned.results.find((r: any) => r.testId === hidden.id).id,
    },
    data: { reviewState: "returned" },
  });
  const outside = await db.organization.create({
    data: { name: tag + " outside", kind: "recorder" },
  });
  await db.examinationRecord.update({
    where: { id: records.outside.id },
    data: { organizationId: outside.id },
  });
  for (const [key, state] of [
    ["draft", "pending"],
    ["draft", "completed"],
    ["draft", "rejected"],
    ["other", "pending"],
    ["outside", "pending"],
  ]) {
    const result = records[key].results.find(
      (r: any) => r.testId === definition.id,
    );
    await db.specimen.create({
      data: {
        recordId: records[key].id,
        label: tag + key + state,
        type: "darah_utuh",
        collectedAt: new Date(),
        collector: "DEMO",
        condition: "DEMO",
        receivedAt: state === "completed" ? new Date() : null,
        rejected: state === "rejected",
        links: { create: { resultId: result.id } },
      },
    });
  }
  for (const key of ["pending", "other", "outside"])
    await db.criticalResultNotification.create({
      data: {
        resultId: records[key].results[0].id,
        ruleId: randomUUID(),
        parameterKey: "hb",
      },
    });
  await db.criticalResultNotification.create({
    data: {
      resultId: records.returned.results.find(
        (r: any) => r.testId === hidden.id,
      ).id,
      ruleId: randomUUID(),
      parameterKey: "DEMO-hidden",
    },
  });
  await db.criticalResultNotification.create({
    data: {
      resultId: records.pending.results[0].id,
      ruleId: randomUUID(),
      parameterKey: "hb",
      acknowledgedAt: new Date(),
    },
  });
});
after(async () => {
  if (app) await app.close();
});

test("Dashboard semua akun menghitung fasilitas yang sama tanpa batas kategori; filter penugasan tetap tersedia", async () => {
  const org = nurse.organizationId;
  const expected = {
    patients: await db.patient.count({ where: { organizationId: org } }),
    draft: await db.examinationRecord.count({ where: { organizationId: org, status: "draft" } }),
    pending: await db.examinationRecord.count({ where: { organizationId: org, status: "pending_review" } }),
    final: await db.examinationRecord.count({ where: { organizationId: org, status: { in: ["final", "amended"] } } }),
  };
  for (const key of ["admin", "nurse", "doctor", "empty"])
    assert.deepEqual(await ok(key, "/summary"), expected);
  const critical = await ok("doctor", "/worklists/critical/search", {
    q: tag,
    state: "pending",
  });
  assert.equal(critical.total, 3);
  const specimens = await ok("nurse", "/worklists/specimens/search", {
    assignment: "mine",
    state: "pending",
    q: tag,
  });
  assert.equal(specimens.total, 1);
  assert.equal(specimens.items[0].record.id, records.draft.id);
});
test("Filter penugasan berlaku sebelum hitungan/paginasi dan tidak menerima ID pengguna lain", async () => {
  const all = await ok("nurse", "/records/search", {
    assignment: "mine",
    q: tag,
    limit: 2,
  });
  assert.equal(all.total, 5);
  const ids: string[] = [];
  for (let page = 1; page <= 3; page++) {
    const list = await ok("nurse", "/records/search", {
      assignment: "mine",
      q: tag,
      page,
      limit: 2,
    });
    ids.push(...list.items.map((r: any) => r.id));
  }
  assert.equal(new Set(ids).size, 5);
  assert.ok(
    !ids.includes(records.other.id) && !ids.includes(records.outside.id),
  );
  const draft = await ok("nurse", "/records/search", {
    assignment: "mine",
    status: "draft",
    q: tag,
  });
  assert.equal(draft.total, 2);
  assert.equal(
    (
      await call("nurse", "/records/search", {
        assignment: sessions.otherNurse.user.id,
      })
    ).status,
    400,
  );
  const query = await ok("nurse", "/records?assignment=mine&q=" + tag);
  assert.equal(query.total, 5);
});
test("Filter hasil dikembalikan mencakup seluruh kategori dan tetap menolak filter tidak valid", async () => {
  const before = await ok("doctor", "/records/search", {
    q: tag,
    status: "draft",
    reviewState: "returned",
  });
  assert.equal(before.total, 1);
  await db.testResult.update({
    where: {
      id: records.returned.results.find((r: any) => r.testId === definition.id)
        .id,
    },
    data: { reviewState: "returned" },
  });
  const after = await ok("doctor", "/records/search", {
    q: tag,
    status: "draft",
    reviewState: "returned",
  });
  assert.equal(after.total, 1);
  assert.equal(after.items[0].id, records.returned.id);
  assert.equal(after.items[0]._count.results, 2);
  assert.deepEqual(await ok("doctor", "/summary"), await ok("admin", "/summary"));
  assert.equal(
    (await call("doctor", "/records/search", { reviewState: "invalid" }))
      .status,
    400,
  );
});
