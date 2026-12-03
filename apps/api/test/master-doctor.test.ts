import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { INestApplication } from "@nestjs/common";
import { createApp } from "../src/main";
import { Database } from "../src/common/database";

const tag = "DEMO-MASTER-DOCTOR-" + randomUUID().slice(0, 8),
  origin = process.env.APP_ORIGIN!;
let app: INestApplication,
  db: Database,
  base: string,
  category: any,
  definition: any,
  template: any,
  panel: any,
  record: any,
  patient: any,
  doctor: any,
  otherDoctor: any,
  emptyDoctor: any,
  report: any;
const sessions: Record<string, any> = {};
const fields = [
  {
    key: "finding",
    name: "Temuan DEMO",
    type: "text",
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
const live = () => ok("admin_nurse", "/records/" + record.id);
const payload = () => ({
  patientId: patient.id,
  assignedToId: sessions.admin_nurse.user.id,
  reviewerId: doctor.id,
  examinedAt: new Date().toISOString(),
  referral: { type: "self" },
  testIds: [definition.id],
});
before(async () => {
  assert.match(new URL(process.env.DATABASE_URL!).pathname, /_test$/);
  app = await createApp();
  await app.listen(0, "127.0.0.1");
  base = (await app.getUrl()) + "/api";
  db = app.get(Database);
  for (const key of ["admin", "admin_nurse", "operator"]) await login(key);
  category = await ok("admin_nurse", "/catalog/categories", {
    code: tag + "-CAT",
    name: tag + " Submodul",
    group: "radiology",
  });
  template = await ok("admin_nurse", "/catalog/templates", {
    code: tag + "-TPL",
    name: tag + " Templat",
    fields,
  });
  definition = await ok("admin_nurse", "/catalog/tests", {
    code: tag + "-TEST",
    name: tag + " Tes",
    categoryId: category.id,
    templateId: template.id,
    parameters: fields,
  });
  panel = await ok("admin_nurse", "/catalog/panels", {
    code: tag + "-PANEL",
    name: tag + " Panel",
    testIds: [definition.id],
  });
  patient = (
    await ok("admin_nurse", "/patients", {
      name: tag,
      birthDate: "1990-01-01",
      sex: "female",
    })
  ).patient;
  for (const key of ["chosen", "other", "empty"]) {
    const user = await ok("admin", "/users", {
      username: tag + key,
      name: tag + key,
      password: process.env.DEMO_PASSWORD,
      role: "admin",
      categories: key === "empty" ? [] : [category.id],
    });
    await login(key, user.username);
  }
  doctor = sessions.chosen.user;
  otherDoctor = sessions.other.user;
  emptyDoctor = sessions.empty.user;
});
after(async () => {
  if (app) await app.close();
});

test("Nama/kode master ganda ditolak sesudah normalisasi, termasuk dua permintaan bersamaan", async () => {
  for (const [kind, item, extra] of [
    ["categories", category, { group: "radiology" }],
    ["templates", template, { fields }],
    ["tests", definition, { categoryId: category.id, parameters: fields }],
    ["panels", panel, { testIds: [definition.id] }],
  ] as any[]) {
    assert.equal(
      (
        await call("admin_nurse", "/catalog/" + kind, {
          ...extra,
          name: "  " + item.name.toUpperCase().replaceAll(" ", "   ") + "  ",
          code: tag + "-NEW-" + kind,
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await call("admin_nurse", "/catalog/" + kind, {
          ...extra,
          name: tag + " fresh " + kind,
          code: "  " + item.code.toLowerCase() + " ",
        })
      ).status,
      409,
    );
  }
  const concurrent = await Promise.all(
    [1, 2].map((i) =>
      call("admin_nurse", "/catalog/categories", {
        name: tag + " Concurrent",
        code: tag + "-CONCURRENT-" + i,
        group: "other",
      }),
    ),
  );
  assert.deepEqual(concurrent.map((r) => r.status).sort(), [201, 409]);
  const another = await ok("admin_nurse", "/catalog/categories", {
    name: tag + " Different",
    code: tag + "-DIFFERENT",
    group: "other",
  });
  assert.equal(
    (
      await call(
        "admin_nurse",
        "/catalog/categories/" + another.id,
        { name: category.name.toLowerCase(), active: true },
        "PATCH",
      )
    ).status,
    409,
  );
});
test("Administrator memilih penilai aktif; akun nonaktif, tidak dikenal dan fasilitas lain ditolak", async () => {
  await db.user.update({ where: { id: emptyDoctor.id }, data: { active: false } });
  for (const reviewerId of [
    randomUUID(),
    emptyDoctor.id,
  ])
    assert.equal(
      (await call("admin_nurse", "/records", { ...payload(), reviewerId }))
        .status,
      400,
    );
  const external = await db.user.create({
    data: {
      username: tag + "external",
      name: tag,
      role: "admin",
      categories: [category.id],
      organizationId: (
        await db.organization.create({
          data: { name: tag + "external", kind: "recorder" },
        })
      ).id,
      passwordHash: "unusable",
    },
  });
  assert.equal(
    (
      await call("admin_nurse", "/records", {
        ...payload(),
        reviewerId: external.id,
      })
    ).status,
    400,
  );
  record = await ok("admin_nurse", "/records", payload());
  assert.equal((await live()).reviewer.name, doctor.name);
  // "other" is created through /users by this facility's admin in before().
  // It is a different reviewer in the SAME facility; external above stays 400.
  assert.equal(sessions.other.user.organizationId, sessions.admin.user.organizationId);
  assert.equal((await call("other", "/records/" + record.id)).status, 200);
  assert.equal(
    (await ok("other", "/records/search", { patientId: patient.id })).total,
    1,
  );
  assert.equal((await ok("other", "/history/" + patient.id)).total, 1);
});
test("Penugasan dokter dapat diubah pada draf dengan revisi, tercatat pada audit dan terkunci setelah dikirim", async () => {
  let r = await live();
  await ok(
    "admin_nurse",
    `/records/${r.id}/doctor`,
    {
      revision: r.revision,
      reviewerId: otherDoctor.id,
      reason: "DEMO ganti dokter",
    },
    "PATCH",
  );
  assert.equal((await live()).reviewerId, otherDoctor.id);
  assert.equal(
    (
      await call(
        "admin_nurse",
        `/records/${r.id}/doctor`,
        {
          revision: r.revision,
          reviewerId: doctor.id,
          reason: "DEMO versi lama",
        },
        "PATCH",
      )
    ).status,
    409,
  );
  r = await live();
  assert.equal(
    (
      await call(
        "operator",
        `/records/${r.id}/doctor`,
        { revision: r.revision - 1, reviewerId: doctor.id, reason: tag },
        "PATCH",
      )
    ).status,
    409,
  );
  await ok(
    "admin_nurse",
    `/records/${r.id}/doctor`,
    {
      revision: r.revision,
      reviewerId: doctor.id,
      reason: "DEMO dokter tujuan",
    },
    "PATCH",
  );
  const audit = await db.auditEvent.findMany({
    where: { action: "DOCTOR_ASSIGNED", resourceId: r.id },
  });
  assert.equal(audit.length, 2);
  r = await live();
  await ok(
    "admin_nurse",
    `/records/${r.id}/results/${r.results[0].id}`,
    {
      revision: r.revision,
      source: "internal",
      performerId: r.organizationId,
      values: [
        { key: "finding", state: "available", text: "Temuan sintetis DEMO" },
      ],
    },
    "PATCH",
  );
  r = await live();
  await ok("admin_nurse", `/records/${r.id}/actions/submit`, {
    revision: r.revision,
  });
  r = await live();
  assert.equal(
    (
      await call(
        "admin_nurse",
        `/records/${r.id}/doctor`,
        { revision: r.revision, reviewerId: otherDoctor.id, reason: tag },
        "PATCH",
      )
    ).status,
    409,
  );
  assert.ok(
    (await ok("chosen", "/notifications")).items.some(
      (n: any) => n.kind === "submitted" && n.record.id === record.id,
    ),
  );
  assert.ok(
    !(await ok("other", "/notifications")).items.some(
      (n: any) => n.record.id === record.id,
    ),
  );
  assert.equal(
    (await ok("other", "/worklists/notes/search", { patientId: patient.id }))
      .total,
    0,
  );
});
test("Administrator menulis diagnosis dan rekomendasi lalu memverifikasi; revisi lama tetap ditolak", async () => {
  for (const kind of ["diagnosis", "recommendation"]) {
    const r = await live();
    const body = {
      revision: r.revision,
      kind,
      text: tag + " " + kind,
      profession: "Dokter",
      source: "Pemeriksaan DEMO",
    };
    assert.equal(
      (await call("admin_nurse", `/records/${r.id}/notes`, body)).status,
      201,
    );
    assert.equal(
      (await call("other", `/records/${r.id}/notes`, body)).status,
      409,
    );
    assert.equal((await call("chosen", `/records/${r.id}/notes`, body)).status, 409);
  }
  let r = await live();
  assert.equal(
    (
      await call(
        "admin_nurse",
        `/records/${r.id}/results/${r.results[0].id}/review`,
        { revision: r.revision, outcome: "approved" },
      )
    ).status,
    201,
  );
  r = await live();
  await ok("chosen", `/records/${r.id}/results/${r.results[0].id}/review`, {
    revision: r.revision,
    outcome: "approved",
  });
  r = await live();
  await ok("chosen", `/records/${r.id}/actions/finalize`, {
    revision: r.revision,
  });
  report = await ok("chosen", `/records/${r.id}/reports/1`);
  assert.equal(report.snapshot.reviewer.name, doctor.name);
  assert.deepEqual(
    report.snapshot.interpretations.map((n: any) => n.kind).sort(),
    ["diagnosis", "recommendation"],
  );
  assert.equal(
    (
      await ok("chosen", "/worklists/notes/search", {
        patientId: patient.id,
        noteKind: "recommendation",
      })
    ).total,
    1,
  );
  for (const path of [`/records/${r.id}/pdf`, `/records/${r.id}/reports/1`]) {
    const response = await fetch(base + path, {
      headers: { Origin: origin, Cookie: sessions.other.cookie },
    });
    // Same-facility reviewer can export; cross-facility denial is tested above.
    assert.equal(response.status, 200);
  }
});
test("Hapus templat/tes/panel mempertahankan laporan historis, menonaktifkan panel terkait dan membebaskan nama/kode", async () => {
  for (const key of ["chosen", "operator"])
    assert.equal(
      (await call(key, `/catalog/tests/${definition.id}`, { revision: -1 }, "DELETE")).status,
      400,
    );
  assert.equal(
    (
      await call(
        "admin_nurse",
        `/catalog/tests/${definition.id}`,
        { version: definition.version + 1 },
        "DELETE",
      )
    ).status,
    409,
  );
  await ok(
    "admin_nurse",
    `/catalog/templates/${template.id}`,
    { version: template.version },
    "DELETE",
  );
  await ok(
    "admin_nurse",
    `/catalog/tests/${definition.id}`,
    { version: definition.version },
    "DELETE",
  );
  let catalog = await ok("admin_nurse", "/catalog");
  assert.ok(!catalog.tests.some((t: any) => t.id === definition.id));
  assert.ok(!catalog.templates.some((t: any) => t.id === template.id));
  assert.equal(
    catalog.panels.find((p: any) => p.id === panel.id).active,
    false,
  );
  assert.equal((await call("admin_nurse", "/records", payload())).status, 400);
  assert.deepEqual(
    await ok("chosen", `/records/${record.id}/reports/1`),
    report,
  );
  const pdf = await fetch(base + `/records/${record.id}/pdf?version=1`, {
    headers: { Origin: origin, Cookie: sessions.chosen.cookie },
  });
  assert.equal(pdf.status, 200);
  assert.match(pdf.headers.get("content-type")!, /pdf/);
  assert.equal(
    Buffer.from(await pdf.arrayBuffer())
      .subarray(0, 4)
      .toString(),
    "%PDF",
  );
  const newTemplate = await ok("admin_nurse", "/catalog/templates", {
    code: template.code,
    name: template.name,
    fields,
  });
  const newDefinition = await ok("admin_nurse", "/catalog/tests", {
    code: definition.code,
    name: definition.name,
    categoryId: category.id,
    templateId: newTemplate.id,
    parameters: fields,
  });
  assert.notEqual(newDefinition.id, definition.id);
  const currentPanel = catalog.panels.find((p: any) => p.id === panel.id);
  await ok(
    "admin_nurse",
    `/catalog/panels/${panel.id}`,
    { version: currentPanel.version },
    "DELETE",
  );
  const newPanel = await ok("admin_nurse", "/catalog/panels", {
    code: panel.code,
    name: panel.name,
    testIds: [newDefinition.id],
  });
  assert.notEqual(newPanel.id, panel.id);
  catalog = await ok("admin_nurse", "/catalog");
  assert.ok(!catalog.panels.some((p: any) => p.id === panel.id));
});
test("Hapus submodul menghapus pilihan seluruh tes anak; master yang sudah dihapus tidak dapat dihidupkan kembali", async () => {
  const catalog = await ok("admin_nurse", "/catalog"),
    children = catalog.tests.filter((t: any) => t.categoryId === category.id);
  assert.ok(children.length);
  const removed = await ok(
    "admin_nurse",
    `/catalog/categories/${category.id}`,
    {},
    "DELETE",
  );
  assert.equal(removed.removedTests, children.length);
  const afterDelete = await ok("admin_nurse", "/catalog");
  assert.ok(!afterDelete.categories.some((c: any) => c.id === category.id));
  assert.ok(!afterDelete.tests.some((t: any) => t.categoryId === category.id));
  assert.equal(
    (
      await call(
        "admin_nurse",
        `/catalog/categories/${category.id}`,
        {},
        "DELETE",
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await call(
        "admin_nurse",
        `/catalog/categories/${category.id}`,
        { name: category.name, active: true },
        "PATCH",
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await call("admin_nurse", "/catalog/tests", {
        code: tag + "-BAD",
        name: tag + "Bad",
        categoryId: category.id,
        parameters: fields,
      })
    ).status,
    404,
  );
  const recreated = await ok("admin_nurse", "/catalog/categories", {
    name: category.name,
    code: category.code,
    group: "radiology",
  });
  assert.notEqual(recreated.id, category.id);
  assert.deepEqual(
    await ok("chosen", `/records/${record.id}/reports/1`),
    report,
  );
});
