import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { INestApplication } from "@nestjs/common";
import { createApp } from "../src/main";
import { Database } from "../src/common/database";
const tag = "DEMO-SUBMODULE-" + randomUUID().slice(0, 8),
  origin = process.env.APP_ORIGIN!;
let app: INestApplication,
  db: Database,
  base: string,
  record: any,
  categories: any[],
  results: any[],
  partial: any;
const sessions: Record<string, any> = {};
async function login(
  key: string,
  username = "DEMO." + key,
  password = process.env.DEMO_PASSWORD,
) {
  const r = await fetch(base + "/auth/login", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  assert.equal(r.status, 201);
  const data = await r.json();
  sessions[key] = {
    cookie: r.headers.get("set-cookie")!.split(";")[0],
    csrf: data.csrf,
  };
  return data;
}
async function call(
  key: string,
  path: string,
  body?: any,
  method = body === undefined ? "GET" : "POST",
) {
  const s = sessions[key],
    r = await fetch(base + path, {
      method,
      headers: {
        Origin: origin,
        Cookie: s.cookie,
        "X-CSRF-Token": s.csrf,
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  return { status: r.status, data: await r.json() };
}
async function ok(key: string, path: string, body?: any) {
  const r = await call(key, path, body);
  assert.ok(r.status < 300, JSON.stringify(r));
  return r.data;
}
before(async () => {
  assert.match(new URL(process.env.DATABASE_URL!).pathname, /_test$/);
  app = await createApp();
  await app.listen(0, "127.0.0.1");
  db = app.get(Database);
  base = (await app.getUrl()) + "/api";
  for (const role of [
    "admin",
    "registration",
    "operator",
    "verifier",
    "auditor",
  ])
    await login(role);
  const catalog = await ok("admin", "/catalog");
  const tests = ["Darah lengkap - DEMO", "Urinalisis lengkap - DEMO"].map(
    (name) => catalog.tests.find((t: any) => t.name === name && t.active),
  );
  categories = tests.map((t) => t.category);
  const referrer = await ok("admin", "/catalog/organizations", {
    name: tag + " pengirim",
    kind: "referrer",
  });
  const patient = (
    await ok("registration", "/patients", {
      name: tag,
      birthDate: "1990-01-01",
      sex: "female",
    })
  ).patient;
  const staff = await ok("registration", "/staff");
  record = await ok("registration", "/records", {
    patientId: patient.id,
    examinedAt: "2026-10-08T10:00:00+07:00",
    assignedToId: staff.find((s: any) => s.role === "admin").id,
    testIds: tests.map((t) => t.id),
    panelIds: [],
    referral: {
      type: "external",
      unit: "DEMO poli submodul",
      senderOrganizationId: referrer.id,
    },
  });
  results = (await ok("operator", "/records/" + record.id)).results;
  const visible = results.find(
      (r) => r.snapshot.categoryId === categories[0].id,
    ),
    hidden = results.find((r) => r.snapshot.categoryId === categories[1].id);
  results = [visible, hidden];
  await db.testResult.update({
    where: { id: hidden.id },
    data: {
      source: "external",
      externalReportNumber: tag,
      externalReportedAt: new Date(),
      responsible: "DEMO mitra",
    },
  });
  for (let i = 0; i < 12; i++)
    await db.specimen.create({
      data: {
        recordId: record.id,
        label: tag + "-" + i,
        type: visible.snapshot.allowedSpecimens[0],
        collectedAt: new Date(),
        collector: "DEMO",
        condition: "DEMO",
        links: { create: { resultId: visible.id } },
      },
    });
  await db.specimen.create({
    data: {
      recordId: record.id,
      label: tag + "-hidden",
      type: "serum",
      collectedAt: new Date(),
      collector: "DEMO",
      condition: "DEMO",
      rejected: true,
      rejectionReason: "DEMO",
      links: { create: { resultId: hidden.id } },
    },
  });
  const folder = resolve(process.env.PRIVATE_STORAGE ?? "private/attachments"),
    demoFile = Buffer.from("%PDF-1.4\n% DEMO submodul sintetis\n%%EOF");
  await mkdir(folder, { recursive: true });
  for (const [resultId, purpose] of [
    [visible.id, "support"],
    [hidden.id, "external_original"],
    [null, "support"],
    [null, "referral"],
  ] as const) {
    const key = randomUUID();
    await writeFile(resolve(folder, key), demoFile, { flag: "wx" });
    await db.attachment.create({
      data: {
        recordId: record.id,
        resultId,
        purpose,
        storageKey: key,
        originalName: "DEMO.pdf",
        mime: "application/pdf",
        size: demoFile.length,
        sha256: createHash("sha256").update(demoFile).digest("hex"),
        uploaderId: staff[0].id,
      },
    });
  }
  for (const resultId of [visible.id, hidden.id, null])
    await db.clinicalNote.create({
      data: {
        recordId: record.id,
        resultId,
        kind: "interpretation",
        text: "DEMO narasi",
        authorId: staff[0].id,
        authorName: "DEMO",
        profession: "DEMO",
        source: "DEMO",
      },
    });
  for (const resultId of [visible.id, hidden.id])
    await db.criticalResultNotification.create({
      data: { resultId, ruleId: randomUUID(), parameterKey: "DEMO" },
    });
  partial = await ok("admin", "/users", {
    username: tag + "-partial",
    name: tag,
    password: process.env.DEMO_PASSWORD,
    role: "admin",
    categories: [categories[0].id],
  });
  await login("partial", partial.username);
});
after(async () => {
  if (app) await app.close();
});
const search = (role: string, kind: string, extra = {}) =>
  ok(role, "/worklists/" + kind + "/search", { q: tag, limit: 10, ...extra });
test("Daftar kerja: izin metadata/medis dan paginasi spesimen sebelum proyeksi", async () => {
  for (const kind of [
    "referrals",
    "specimens",
    "partners",
    "critical",
    "documents",
    "notes",
  ])
    assert.equal(
      (await call("admin", "/worklists/" + kind + "/search", {})).status,
      201,
    );
  assert.equal((await search("registration", "referrals")).total, 1);
  for (const kind of [
    "specimens",
    "partners",
    "critical",
    "documents",
    "notes",
  ])
    assert.equal(
      (await call("registration", "/worklists/" + kind + "/search", {})).status,
      201,
    );
  const a = await search("partial", "specimens", { page: 1 }),
    b = await search("partial", "specimens", { page: 2 });
  assert.equal(a.total, 13);
  assert.equal(a.items.length, 10);
  assert.equal(b.items.length, 3);
  assert.ok([...a.items, ...b.items].some((s: any) => s.label.endsWith("hidden")));
  assert.equal(
    (await search("operator", "specimens", { state: "rejected" })).total,
    1,
  );
});
test("Daftar kerja: hasil mitra, notifikasi, dokumen dan catatan tetap dalam kategori", async () => {
  assert.equal((await search("partial", "partners")).total, 1);
  const partners = await search("auditor", "partners");
  assert.equal(partners.total, 1);
  assert.equal(partners.items[0].originalDocuments, 1);
  assert.ok(!("snapshot" in partners.items[0]));
  const critical = await search("partial", "critical", { state: "pending" });
  assert.equal(critical.total, 2);
  assert.ok(critical.items.some((n: any) => n.result.id === results[0].id));
  const docs = await search("partial", "documents");
  assert.equal(docs.total, 4);
  assert.ok(docs.items.every((f: any) => !f.storageKey && !f.sha256));
  assert.equal((await search("auditor", "documents")).total, 4);
  assert.equal((await search("partial", "notes")).total, 3);
  assert.equal((await search("auditor", "notes")).total, 3);
  assert.equal(
    (await search("partial", "documents", { purpose: "referral" })).total,
    1,
  );
});
test("Filter submodul: kategori tanpa hak, rentang tanggal dan jenis tidak valid", async () => {
  assert.equal(
    (await search("partial", "specimens", { categoryId: categories[1].id }))
      .total,
    1,
  );
  assert.equal(
    (
      await ok("partial", "/records/search", {
        q: tag,
        categoryId: categories[1].id,
      })
    ).total,
    1,
  );
  assert.equal(
    (await call("operator", "/worklists/nope/search", {})).status,
    400,
  );
  assert.equal(
    (
      await call("operator", "/worklists/specimens/search", {
        from: "2026-10-09",
        to: "2026-10-08",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await call("operator", "/worklists/partners/search", {
        state: "rejected",
      })
    ).status,
    400,
  );
  const otherOrg = await db.organization.create({
    data: { name: tag + " other", kind: "recorder", demo: true },
  });
  await db.examinationRecord.update({
    where: { id: record.id },
    data: { organizationId: otherOrg.id },
  });
  try {
    for (const kind of [
      "referrals",
      "specimens",
      "partners",
      "critical",
      "documents",
      "notes",
    ])
      assert.equal((await search("auditor", kind)).total, 0);
  } finally {
    await db.examinationRecord.update({
      where: { id: record.id },
      data: { organizationId: partial.organizationId },
    });
  }
});
test("Spesimen dapat diperbarui: penerimaan, konflik, spesimen bersama dan hasil final", async () => {
  const live = await ok("operator", "/records/" + record.id),
    specimen = await db.specimen.findUniqueOrThrow({
      where: { label: tag + "-0" },
    });
  const body = {
    revision: live.revision,
    label: specimen.label,
    type: results[0].snapshot.allowedSpecimens[0],
    collectedAt: specimen.collectedAt.toISOString(),
    receivedAt: new Date(specimen.collectedAt.getTime() + 60000).toISOString(),
    collector: "DEMO",
    condition: "DEMO diterima",
    rejected: false,
    resultIds: [results[0].id],
  };
  const path = "/records/" + record.id + "/specimens/" + specimen.id;
  assert.equal((await call("registration", path, body, "PATCH")).status, 200);
  body.revision = (await ok("operator", "/records/" + record.id)).revision;
  assert.equal((await call("operator", path, body, "PATCH")).status, 200);
  assert.equal((await call("operator", path, body, "PATCH")).status, 409);
  assert.equal(
    (await search("operator", "specimens", { state: "completed" })).total,
    1,
  );
  body.revision = (await ok("operator", "/records/" + record.id)).revision;
  await db.resultSpecimen.create({
    data: { specimenId: specimen.id, resultId: results[1].id },
  });
  try {
    // Same facility permits edits; specimen/test compatibility still rejects
    // linking this blood specimen to the urine test (independent of role).
    assert.equal((await call("partial", path, { ...body, resultIds: [results[0].id, results[1].id] }, "PATCH")).status, 400);
  } finally {
    await db.resultSpecimen.delete({
      where: {
        resultId_specimenId: {
          resultId: results[1].id,
          specimenId: specimen.id,
        },
      },
    });
  }
  await db.examinationRecord.update({
    where: { id: record.id },
    data: { status: "final", finalizedAt: new Date() },
  });
  try {
    assert.equal((await call("operator", path, body, "PATCH")).status, 409);
  } finally {
    await db.examinationRecord.update({
      where: { id: record.id },
      data: { status: "draft", finalizedAt: null },
    });
  }
});
test("Pasien ganda: nama/tanggal atau identitas, organisasi dan paginasi", async () => {
  const common = {
    organizationId: partial.organizationId,
    sex: "unknown",
    demo: true,
  };
  for (const name of [tag + " DUP", (tag + " DUP").toLowerCase()])
    await db.patient.create({
      data: { ...common, name, birthDate: new Date("1990-01-01") },
    });
  for (const [name, birth] of [
    [tag + " ID1", "1991-01-01"],
    [tag + " ID2", "1992-01-01"],
  ])
    await db.patient.create({
      data: { ...common, name, identity: tag, birthDate: new Date(birth) },
    });
  const page = await ok("registration", "/patients/duplicate-search", {
    q: tag,
    page: 1,
    limit: 1,
  });
  assert.equal(page.total, 4);
  assert.equal(page.items.length, 1);
  assert.equal(
    // Facility is enforced in patient search; admin now has patient.read too.
    (await call("admin", "/patients/duplicate-search", {})).status,
    201,
  );
});
test("Akun sendiri: perubahan sandi, pencabutan sesi lain dan matriks peran", async () => {
  const user = await ok("admin", "/users", {
    username: tag + "-self",
    name: tag,
    password: process.env.DEMO_PASSWORD,
    role: "admin",
    categories: [],
  });
  await login("self", user.username);
  await login("self2", user.username);
  const list = await ok("self", "/auth/sessions");
  assert.equal(list.length, 2);
  assert.equal(list.filter((s: any) => s.current).length, 1);
  assert.ok(list.every((s: any) => !s.id));
  assert.equal(
    (
      await call("self", "/auth/password", {
        currentPassword: "wrong",
        newPassword: "DEMO new valid password",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await call("self", "/auth/password", {
        currentPassword: process.env.DEMO_PASSWORD,
        newPassword: "short",
      })
    ).status,
    400,
  );
  const password = "DEMO new valid password " + randomUUID();
  await ok("self", "/auth/password", {
    currentPassword: process.env.DEMO_PASSWORD,
    newPassword: password,
  });
  assert.equal((await call("self2", "/auth/me")).status, 401);
  assert.equal((await call("self", "/auth/me")).status, 200);
  await login("self3", user.username, password);
  await ok("self", "/auth/sessions/revoke-other", {});
  assert.equal((await call("self3", "/auth/me")).status, 401);
  const roles = await ok("self", "/roles");
  assert.equal(roles.length, 1);
  assert.ok(
    roles.find((r: any) => r.role === "admin").permissions.includes("verify"),
  );
  const audit = await ok(
    "admin",
    "/audit?action=PASSWORD_CHANGED&userId=" + user.id,
  );
  assert.equal(audit.total, 1);
  assert.ok(!JSON.stringify(audit).includes(password));
});
