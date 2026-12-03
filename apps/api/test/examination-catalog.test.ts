import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { INestApplication } from "@nestjs/common";
import { createApp } from "../src/main";
import { Database } from "../src/common/database";
const tag = "DEMO-CATALOG-" + randomUUID().slice(0, 8),
  origin = process.env.APP_ORIGIN!;
let app: INestApplication,
  db: Database,
  base: string,
  template: any,
  panel: any,
  record: any;
const sessions: Record<string, any> = {},
  categories: any[] = [],
  definitions: any[] = [];
const modules = [
  { key: "blood", group: "laboratory", allowedSpecimens: ["serum"] },
  { key: "laboratory", group: "laboratory", allowedSpecimens: ["urine"] },
  { key: "radiology", group: "radiology", allowedSpecimens: [] },
  { key: "other", group: "other", allowedSpecimens: [] },
];
const fields = [
  {
    key: "finding",
    name: "Temuan sintetis DEMO",
    type: "narrative",
    reference: { kind: "na" },
  },
];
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
const live = () => ok("nurse", "/records/" + record.id);
before(async () => {
  assert.match(new URL(process.env.DATABASE_URL!).pathname, /_test$/);
  app = await createApp();
  await app.listen(0, "127.0.0.1");
  db = app.get(Database);
  base = (await app.getUrl()) + "/api";
  for (const key of ["admin", "registration", "nurse", "doctor", "operator"])
    await login(key);
});
after(async () => {
  if (app) await app.close();
});
test("Semua Administrator dapat mengelola master, fasilitas, pengguna dan aturan kritis; masukan tetap divalidasi", async () => {
  for (const key of ["admin", "nurse"])
    assert.ok(sessions[key].permissions.includes("catalog.examinations.write"));
  for (const key of ["doctor", "operator"]) {
    assert.ok(
      sessions[key].permissions.includes("catalog.examinations.write"),
    );
    for (const kind of ["categories", "tests", "templates", "panels"]) {
      assert.equal((await call(key, "/catalog/" + kind, {})).status, 400);
      assert.equal(
        (await call(key, "/catalog/" + kind + "/" + randomUUID(), {}, "PATCH"))
          .status,
        400,
      );
    }
  }
  assert.ok(sessions.nurse.permissions.includes("catalog.write"));
  for (const path of [
    "/catalog/organizations",
    "/catalog/practitioners",
    "/users",
    "/catalog/critical-rules",
  ])
    assert.equal((await call("nurse", path, {})).status, 400);
});
test("Perawat membuat kategori, templat, tes empat modul dan panel; versi master tidak mengubah snapshot pemeriksaan", async () => {
  for (const module of modules)
    categories.push(
      await ok("nurse", "/catalog/categories", {
        code: tag + module.key,
        name: tag + " " + module.key,
        group: module.group,
      }),
    );
  template = await ok("nurse", "/catalog/templates", {
    code: tag + "-TPL",
    name: tag,
    fields,
  });
  for (const [i, module] of modules.entries())
    definitions.push(
      await ok("nurse", "/catalog/tests", {
        code: tag + "-" + module.key,
        name: tag + " tes " + module.key,
        categoryId: categories[i].id,
        templateId: template.id,
        parameters: fields,
        allowedSpecimens: module.allowedSpecimens,
      }),
    );
  panel = await ok("nurse", "/catalog/panels", {
    code: tag + "-PANEL",
    name: tag,
    testIds: definitions.map((t) => t.id),
  });
  const patient = (
    await ok("registration", "/patients", {
      name: tag,
      birthDate: "1990-01-01",
      sex: "female",
    })
  ).patient;
  record = await ok("nurse", "/records", {
    patientId: patient.id,
    assignedToId: sessions.nurse.user.id,
    examinedAt: new Date().toISOString(),
    referral: { type: "self" },
    panelIds: [panel.id],
  });
  const original = await live();
  assert.equal(original.results.length, 4);
  for (const [i, t] of definitions.entries()) {
    const body = {
      code: t.code,
      name: t.name + " v2",
      categoryId: t.categoryId,
      templateId: template.id,
      parameters: [{ ...fields[0], name: "Temuan versi baru DEMO" }],
      allowedSpecimens: t.allowedSpecimens,
      active: true,
      version: t.version,
    };
    definitions[i] = await ok(
      i % 2 ? "admin" : "nurse",
      "/catalog/tests/" + t.id,
      body,
      "PATCH",
    );
    assert.equal(
      (await call("nurse", "/catalog/tests/" + t.id, body, "PATCH")).status,
      409,
    );
    assert.equal(await db.catalogVersion.count({ where: { testId: t.id } }), 2);
  }
  await ok(
    "nurse",
    "/catalog/templates/" + template.id,
    { name: tag + " v2", fields, active: true, version: template.version },
    "PATCH",
  );
  await ok(
    "nurse",
    "/catalog/panels/" + panel.id,
    {
      name: tag + " v2",
      testIds: definitions.map((t) => t.id),
      active: true,
      version: panel.version,
    },
    "PATCH",
  );
  await ok(
    "nurse",
    "/catalog/categories/" + categories[0].id,
    { name: tag + " darah", active: true },
    "PATCH",
  );
  assert.deepEqual(
    (await live()).results.map((t: any) => t.snapshot),
    original.results.map((t: any) => t.snapshot),
  );
  const catalog = await ok("nurse", "/catalog");
  assert.equal(
    catalog.tests.filter(
      (t: any) =>
        definitions.some((d) => d.id === t.id) && t.active && t.category.active,
    ).length,
    4,
  );
  assert.ok(
    await db.auditEvent.findFirst({
      where: {
        userId: sessions.nurse.user.id,
        action: "POST:/api/catalog/tests",
      },
    }),
  );
});
test("Tes master baru: perawat input empat modul, dokter menilai sesuai kategori lalu mengesahkan", async () => {
  const user = await ok("admin", "/users", {
    username: tag + "doctor",
    name: tag + " doctor",
    role: "admin",
    categories: categories.map((c) => c.id),
    password: process.env.DEMO_PASSWORD,
  });
  await login("scoped", user.username);
  assert.equal((await call("doctor", "/records/" + record.id)).status, 200);
  for (const t of (await live()).results) {
    let r = await live();
    const body = {
      revision: r.revision,
      source: "internal",
      performerId: r.organizationId,
      values: [
        {
          key: "finding",
          state: "available",
          text: "Hasil sintetis DEMO untuk uji alur",
        },
      ],
    };
    assert.equal(
      (await call("scoped", `/records/${r.id}/results/${t.id}`, body, "PATCH"))
        .status,
      200,
    );
    body.revision = (await live()).revision;
    await ok("nurse", `/records/${r.id}/results/${t.id}`, body, "PATCH");
    if (t.snapshot.allowedSpecimens.length) {
      r = await live();
      await ok("nurse", `/records/${r.id}/specimens`, {
        revision: r.revision,
        label: tag + t.id,
        type: t.snapshot.allowedSpecimens[0],
        collectedAt: "2026-10-09T09:00:00+07:00",
        receivedAt: "2026-10-09T09:05:00+07:00",
        collector: "DEMO perawat",
        condition: "DEMO baik",
        resultIds: [t.id],
      });
    }
  }
  let r = await live();
  await ok("nurse", `/records/${r.id}/actions/submit`, {
    revision: r.revision,
  });
  for (const t of r.results) {
    r = await live();
    const body = { revision: r.revision, outcome: "approved" };
    assert.equal(
      (await call("nurse", `/records/${r.id}/results/${t.id}/review`, body))
        .status,
      201,
    );
    body.revision = (await live()).revision;
    await ok("scoped", `/records/${r.id}/results/${t.id}/review`, body);
  }
  r = await live();
  await ok("scoped", `/records/${r.id}/notes`, {
    revision: r.revision,
    kind: "interpretation",
    text: "Penilaian sintetis DEMO",
    profession: "Dokter",
    source: "DEMO internal",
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
  await ok("scoped", `/records/${r.id}/actions/finalize`, {
    revision: r.revision,
  });
  assert.equal((await live()).status, "final");
});
test("Nonaktifkan tes atau kategori menghentikan pencatatan baru tanpa mengubah laporan final", async () => {
  const original = (await live()).results.map((t: any) => t.snapshot);
  const t = definitions[0];
  await ok(
    "nurse",
    "/catalog/tests/" + t.id,
    {
      code: t.code,
      name: t.name,
      categoryId: t.categoryId,
      parameters: t.parameters,
      allowedSpecimens: t.allowedSpecimens,
      active: false,
      version: t.version,
    },
    "PATCH",
  );
  await ok(
    "nurse",
    "/catalog/categories/" + categories[1].id,
    { name: categories[1].name, active: false },
    "PATCH",
  );
  for (const testId of [t.id, definitions[1].id])
    assert.equal(
      (
        await call("nurse", "/records", {
          patientId: record.patientId,
          assignedToId: sessions.nurse.user.id,
          examinedAt: new Date().toISOString(),
          referral: { type: "self" },
          testIds: [testId],
        })
      ).status,
      400,
    );
  assert.deepEqual(
    (await live()).results.map((t: any) => t.snapshot),
    original,
  );
});
