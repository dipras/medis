import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { INestApplication } from "@nestjs/common";
import { createApp } from "../src/main";
import { Database } from "../src/common/database";
const tag = "DEMO-CLINICAL-ROLE-" + randomUUID().slice(0, 8),
  origin = process.env.APP_ORIGIN!;
let app: INestApplication,
  db: Database,
  base: string,
  record: any,
  patient: any,
  tests: any[],
  nurse: any,
  doctor: any;
const sessions: Record<string, any> = {};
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
    user: data.user,
    permissions: data.permissions,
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
  const data = await response.json();
  return { status: response.status, data };
}
async function ok(key: string, path: string, body?: any, method?: string) {
  const response = await call(key, path, body, method);
  assert.ok(
    response.status < 300,
    "Status " + response.status + ": " + JSON.stringify(response.data),
  );
  return response.data;
}
const live = () => ok("nurse", "/records/" + record.id);
before(async () => {
  assert.match(new URL(process.env.DATABASE_URL!).pathname, /_test$/);
  app = await createApp();
  await app.listen(0, "127.0.0.1");
  db = app.get(Database);
  base = (await app.getUrl()) + "/api";
  for (const role of ["admin", "registration", "nurse", "doctor", "operator"])
    await login(role);
  nurse = sessions.nurse.user;
  doctor = sessions.doctor.user;
  const catalog = await ok("admin", "/catalog");
  tests = ["Darah lengkap - DEMO", "Urinalisis lengkap - DEMO"].map((name) =>
    catalog.tests.find((t: any) => t.name === name && t.active),
  );
  patient = (
    await ok("registration", "/patients", {
      name: tag,
      birthDate: "1990-01-01",
      sex: "female",
    })
  ).patient;
  record = await ok("registration", "/records", {
    patientId: patient.id,
    assignedToId: nurse.id,
    examinedAt: "2026-10-08T10:00:00+07:00",
    testIds: tests.map((t) => t.id),
    referral: { type: "self" },
  });
});
after(async () => {
  if (app) await app.close();
});
test("Semua akun memakai Administrator pada pengguna, staff, izin dan OpenAPI", async () => {
  const roles = await ok("admin", "/roles");
  assert.equal(roles.length, 1);
  assert.ok(
    roles[0].role === "admin" && roles[0].permissions.includes("verify"),
  );
  assert.ok(
    sessions.nurse.permissions.includes("verify"),
  );
  assert.ok(sessions.doctor.permissions.includes("diagnosis.write"));
  assert.ok(sessions.nurse.permissions.includes("diagnosis.write"));
  assert.ok(sessions.admin.permissions.includes("medical.read"));
  assert.equal(await db.user.count({ where: { role: { not: "admin" } } }), 0);
  const staff = await ok("registration", "/staff");
  assert.ok(staff.some((u: any) => u.id === nurse.id && u.role === "admin"));
  assert.ok(staff.some((u: any) => u.id === doctor.id && u.role === "admin"));
  const document = await (await fetch(base + "/docs-json")).json();
  for (const schema of ["User", "UserUpdate"]) {
    assert.deepEqual(document.components.schemas[schema].properties.role.enum, ["admin"]);
  }
});
test("Administrator input hasil/spesimen, diagnosis dan pemeriksaan lintas penugasan; revisi tetap terlindungi", async () => {
  let r = await live();
  const result = r.results[0];
  await ok(
    "nurse",
    "/records/" + r.id + "/results/" + result.id,
    {
      revision: r.revision,
      values: result.snapshot.parameters.map((p: any) => ({
        key: p.key,
        state: "not_tested",
      })),
      source: "internal",
      performerId: r.organizationId,
    },
    "PATCH",
  );
  r = await live();
  const specimen = await ok("nurse", "/records/" + r.id + "/specimens", {
    revision: r.revision,
    label: tag,
    type: result.snapshot.allowedSpecimens[0],
    collectedAt: "2026-10-08T09:00:00+07:00",
    collector: "DEMO perawat",
    condition: "DEMO",
    resultIds: [result.id],
  });
  const found = await ok("nurse", "/specimens/lookup", {
    barcode: specimen.barcode,
  });
  assert.equal(found.record.id, r.id);
  r = await live();
  assert.equal(
    (
      await call("nurse", "/records/" + r.id + "/notes", {
        revision: r.revision,
        kind: "diagnosis",
        text: "DEMO",
        profession: "Perawat",
        source: "DEMO",
      })
    ).status,
    201,
  );
  r = await live();
  const other = await ok("registration", "/records", {
    patientId: patient.id,
    assignedToId: sessions.operator.user.id,
    examinedAt: "2026-10-08T10:00:00+07:00",
    testIds: [tests[0].id],
    referral: { type: "self" },
  });
  let foreign = await ok("nurse", "/records/" + other.id);
  assert.equal(
    (
      await call(
        "nurse",
        "/records/" + other.id + "/results/" + foreign.results[0].id,
        {
          revision: foreign.revision,
          values: foreign.results[0].snapshot.parameters.map((p: any) => ({
            key: p.key,
            state: "not_tested",
          })),
          performerId: foreign.organizationId,
        },
        "PATCH",
      )
    ).status,
    200,
  );
  foreign = await ok("nurse", "/records/" + other.id);
  assert.equal(
    (
      await call(
        "nurse",
        "/records/" + other.id + "/referral",
        { revision: foreign.revision, referral: { type: "self" } },
        "PATCH",
      )
    ).status,
    200,
  );
  await ok("nurse", "/records/" + r.id + "/actions/submit", {
    revision: r.revision,
  });
  r = await live();
  assert.equal(
    (
      await call("nurse", "/records/" + r.id + "/actions/finalize", {
        revision: r.revision - 1,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await call(
        "nurse",
        "/records/" + r.id + "/results/" + r.results[0].id + "/review",
        { revision: r.revision, outcome: "approved" },
      )
    ).status,
    201,
  );
});
test("Administrator membaca dan menilai seluruh kategori pada detail, spesimen dan laporan; fasilitas lain tetap terisolasi", async () => {
  const r = await live(),
    allowed = r.results[0],
    hidden = r.results[1];
  const limited = await ok("admin", "/users", {
    username: tag + "-doctor",
    name: "DEMO dokter terbatas",
    password: process.env.DEMO_PASSWORD,
    role: "admin",
    categories: [allowed.snapshot.categoryId],
  });
  await login("limited", limited.username);
  const scoped = await ok("limited", "/records/" + r.id);
  const hiddenSpecimen = await db.specimen.create({
    data: {
      recordId: r.id,
      label: tag + "-hidden",
      type: hidden.snapshot.allowedSpecimens[0],
      collectedAt: new Date(),
      collector: "DEMO",
      condition: "DEMO",
      links: { create: { resultId: hidden.id } },
    },
  });
  const worklist = await ok("limited", "/worklists/specimens/search", {
    q: tag,
  });
  assert.ok(worklist.items.some((s: any) => s.id === hiddenSpecimen.id));
  assert.equal(
    (
      await call("limited", "/specimens/lookup", {
        barcode: hiddenSpecimen.barcode,
      })
    ).status,
    201,
  );
  assert.equal(
    (
      await call(
        "limited",
        "/records/" + r.id + "/specimens/" + hiddenSpecimen.id + "/label-data",
      )
    ).status,
    200,
  );
  assert.equal(scoped.results.length, 2);
  assert.equal(scoped.results[0].id, allowed.id);
  assert.equal(
    (
      await ok("limited", "/records/search", {
        q: tag,
        categoryId: hidden.snapshot.categoryId,
      })
    ).total,
    1,
  );
  assert.equal(
    (
      await call(
        "limited",
        "/records/" + r.id + "/results/" + hidden.id + "/review",
        { revision: r.revision, outcome: "approved" },
      )
    ).status,
    201,
  );
  await ok(
    "limited",
    "/records/" + r.id + "/results/" + allowed.id + "/review",
    { revision: (await live()).revision, outcome: "approved" },
  );
  const reviewed = await live();
  assert.equal(
    (
      await call("limited", "/records/" + r.id + "/actions/finalize", {
        revision: reviewed.revision - 1,
      })
    ).status,
    409,
  );
  await ok("doctor", "/records/" + r.id + "/actions/finalize", {
    revision: reviewed.revision,
  });
  const report = await ok("limited", "/records/" + r.id + "/reports/1");
  assert.equal(report.snapshot.results.length, 2);
  assert.equal(report.snapshot.authorId, doctor.id);
  assert.ok(
    report.snapshot.specimens.some((s: any) => s.id === hiddenSpecimen.id),
  );
  const history = await ok("limited", "/history/" + patient.id);
  assert.ok(
    history.items.some((item: any) => item.results.some((result: any) => result.snapshot.categoryId === hidden.snapshot.categoryId)),
  );
  assert.equal((await live()).status, "final");
  const otherOrganization = await db.organization.create({
    data: { name: tag + " organisasi lain", kind: "recorder", demo: true },
  });
  await db.examinationRecord.update({
    where: { id: record.id },
    data: { organizationId: otherOrganization.id },
  });
  try {
    assert.equal((await call("doctor", "/records/" + record.id)).status, 404);
  } finally {
    await db.examinationRecord.update({
      where: { id: record.id },
      data: { organizationId: doctor.organizationId },
    });
  }
});
test("Administrator tanpa kategori dapat membaca hasil; perubahan akun mencabut sesi dan role lama ditolak", async () => {
  const user = await ok("admin", "/users", {
    username: tag + "-change",
    name: "DEMO perubahan peran",
    password: process.env.DEMO_PASSWORD,
    role: "admin",
    categories: [],
  });
  await login("change", user.username);
  assert.equal((await call("change", "/records/" + record.id)).status, 200);
  assert.ok((await ok("change", "/records/search", {})).total > 0);
  for (const role of ["doctor", "nurse", "admin_nurse", "operator", "registration", "verifier", "auditor"])
    assert.equal((await call("admin", "/users/" + user.id, { active: true, role, categories: [] }, "PATCH")).status, 400);
  await assert.rejects(db.user.update({ where: { id: user.id }, data: { role: "doctor" } }));
  await ok(
    "admin",
    "/users/" + user.id,
    { active: true, role: "admin", categories: [] },
    "PATCH",
  );
  assert.equal((await call("change", "/auth/me")).status, 401);
  await login("change", user.username);
  assert.equal((await ok("change", "/auth/me")).user.role, "admin");
  assert.ok(sessions.change.permissions.includes("verify"));
});
