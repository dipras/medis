import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { INestApplication } from "@nestjs/common";
import PNG from "png-js";
import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HybridBinarizer,
  MultiFormatReader,
  RGBLuminanceSource,
} from "@zxing/library";
import { createApp } from "../src/main";
import { Database } from "../src/common/database";
import { RecordsService } from "../src/modules/records";
import {
  createSpecimenBarcode,
  createSpecimenLabelPdf,
  SpecimenLabel,
} from "../src/modules/specimens";
const tag = "DEMO-LABEL-" + randomUUID().slice(0, 8),
  origin = process.env.APP_ORIGIN!;
let app: INestApplication,
  db: Database,
  base: string,
  record: any,
  visible: any,
  hidden: any,
  oldReport: any;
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
    actor: data.user,
  };
}
const call = (key: string, path: string, body?: any) =>
  fetch(base + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      Origin: origin,
      Cookie: sessions[key].cookie,
      "X-CSRF-Token": sessions[key].csrf,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
async function ok(key: string, path: string, body?: any) {
  const response = await call(key, path, body);
  assert.ok(response.ok, "Respons tidak berhasil: " + response.status);
  return response.json();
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
    referral: { type: "self" },
  });
  const live = await ok("operator", "/records/" + record.id);
  record.patientId = patient.id;
  const created = await Promise.all(
    live.results.map((r: any, i: number) =>
      db.specimen.create({
        data: {
          recordId: record.id,
          label: tag + "-" + i,
          type: r.snapshot.allowedSpecimens[0],
          collectedAt: new Date("2026-10-08T02:00:00Z"),
          collector: "DEMO petugas",
          condition: "DEMO",
          links: { create: { resultId: r.id } },
        },
      }),
    ),
  );
  visible = created[0];
  hidden = created[1];
  const partial = await ok("admin", "/users", {
    username: tag + "-partial",
    name: "DEMO verifier label",
    password: process.env.DEMO_PASSWORD,
    role: "admin",
    categories: [live.results[0].snapshot.categoryId],
  });
  await login("partial", partial.username);
});
after(async () => {
  if (app) await app.close();
});
test("Barcode unik pada input bersamaan, tetap saat pembaruan dan tidak bisa ditimpa", async () => {
  const rows = await Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      db.specimen.create({
        data: {
          recordId: record.id,
          label: tag + "-concurrent-" + i,
          type: visible.type,
          collectedAt: new Date(),
          collector: "DEMO",
          condition: "DEMO",
        },
      }),
    ),
  );
  assert.equal(new Set(rows.map((s) => s.barcode)).size, 20);
  assert.ok(rows.every((s) => /^SP-[1-9][0-9]+$/.test(s.barcode)));
  const changed = await db.specimen.update({
    where: { id: visible.id },
    data: { label: tag + "-changed" },
  });
  assert.equal(changed.barcode, visible.barcode);
  await assert.rejects(
    db.specimen.update({
      where: { id: visible.id },
      data: { barcode: "SP-999999999999999" },
    }),
  );
});
test("Pencarian barcode: Administrator seluruh kategori dalam fasilitas, CSRF, validasi dan audit", async () => {
  // All these accounts were seeded in the same organization. The later block
  // moves the record to another organization and still requires HTTP 404.
  const sameFacility = await db.user.findMany({ where: { username: { in: ["DEMO.admin", "DEMO.registration", "DEMO.operator"] } } });
  assert.ok(sameFacility.every(u => u.organizationId === sessions.operator.actor.organizationId));
  for (const role of ["admin", "registration"])
    assert.equal(
      (await call(role, "/specimens/lookup", { barcode: visible.barcode }))
        .status,
      201,
    );
  assert.equal(
    (await call("partial", "/specimens/lookup", { barcode: hidden.barcode }))
      .status,
    201,
  );
  const found = await ok("partial", "/specimens/lookup", {
    barcode: "  " + visible.barcode + "  ",
  });
  assert.equal(found.specimen.id, visible.id);
  assert.equal(found.record.patient.name, tag);
  assert.ok(!("results" in found.record));
  assert.ok(!("identity" in found.record.patient));
  assert.equal(
    (
      await call("operator", "/specimens/lookup", {
        barcode: "SP-999999999999999",
      })
    ).status,
    404,
  );
  assert.equal(
    (await call("operator", "/specimens/lookup", { barcode: tag })).status,
    400,
  );
  assert.equal(
    (
      await call("operator", "/specimens/lookup", {
        barcode: visible.barcode,
        patientId: record.patientId,
      })
    ).status,
    400,
  );
  const noCsrf = await fetch(base + "/specimens/lookup", {
    method: "POST",
    headers: {
      Cookie: sessions.operator.cookie,
      Origin: origin,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ barcode: visible.barcode }),
  });
  assert.equal(noCsrf.status, 403);
  const other = await db.organization.create({
    data: { name: tag + " other", kind: "recorder", demo: true },
  });
  await db.examinationRecord.update({
    where: { id: record.id },
    data: { organizationId: other.id },
  });
  try {
    assert.equal(
      (await call("auditor", "/specimens/lookup", { barcode: visible.barcode }))
        .status,
      404,
    );
  } finally {
    await db.examinationRecord.update({
      where: { id: record.id },
      data: { organizationId: sessions.operator.actor.organizationId },
    });
  }
  assert.ok(
    await db.auditEvent.findFirst({
      where: { action: "SPECIMEN_BARCODE_LOOKUP", resourceId: visible.id },
    }),
  );
});
test("PDF label privat: format, jumlah, izin kategori dan ekspor tanpa mengubah revision", async () => {
  const path = "/records/" + record.id + "/specimens/" + visible.id;
  for (const role of ["admin", "registration"])
    assert.equal((await call(role, path + "/label")).status, 200);
  assert.equal(
    (
      await call(
        "partial",
        "/records/" + record.id + "/specimens/" + hidden.id + "/label",
      )
    ).status,
    200,
  );
  assert.equal((await call("operator", path + "/label?copies=11")).status, 400);
  assert.equal(
    (await call("operator", path + "/label?format=unknown")).status,
    400,
  );
  const revision = (await ok("operator", "/records/" + record.id)).revision;
  for (const format of ["a4", "thermal"]) {
    const response = await call(
      "partial",
      path + "/label?format=" + format + "&copies=10",
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("content-type"), "application/pdf");
    const pdf = Buffer.from(await response.arrayBuffer());
    assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
    const pages = [...pdf.toString("latin1").matchAll(/\/Type \/Page\b/g)]
      .length;
    assert.equal(pages, format === "a4" ? 2 : 10);
  }
  assert.equal(
    (await ok("operator", "/records/" + record.id)).revision,
    revision,
  );
  assert.ok(
    await db.auditEvent.findFirst({
      where: { action: "SPECIMEN_LABEL_EXPORT", resourceId: visible.id },
    }),
  );
});
test("Cetak ulang memakai identitas/spesimen versi final lama; barcode tambahan tidak mengubah JSON lama", async () => {
  const service = app.get(RecordsService);
  const snapshot = await service.snapshot(
    await service.get(sessions.operator.actor, record.id),
  );
  snapshot.version = 1;
  snapshot.status = "final";
  snapshot.finalizedAt = new Date().toISOString();
  // Simulates an immutable report made before barcode migration.
  for (const s of snapshot.specimens) delete s.barcode;
  for (const r of snapshot.results)
    for (const l of r.specimenLinks) delete l.specimen.barcode;
  oldReport = await db.reportVersion.create({
    data: {
      recordId: record.id,
      version: 1,
      snapshot,
      authorId: sessions.verifier.actor.id,
      authorName: "DEMO pengesah",
    },
  });
  await db.examinationRecord.update({
    where: { id: record.id },
    data: { status: "final", finalizedAt: new Date() },
  });
  await db.patient.update({
    where: { id: record.patientId },
    data: { name: tag + " new identity" },
  });
  await db.specimen.update({
    where: { id: visible.id },
    data: { label: tag + " new label" },
  });
  const path = "/records/" + record.id + "/specimens/" + visible.id;
  const data = await ok("partial", path + "/label-data?version=1");
  assert.equal(data.patient.name, tag);
  assert.equal(data.specimen.label, tag + "-changed");
  assert.equal(data.specimen.barcode, visible.barcode);
  assert.equal(data.version, 1);
  assert.deepEqual(await ok("partial", path + "/label-data"), data);
  assert.equal(
    (await call("partial", path + "/label-data?version=99999")).status,
    404,
  );
  assert.deepEqual(
    (await db.reportVersion.findUniqueOrThrow({ where: { id: oldReport.id } }))
      .snapshot,
    oldReport.snapshot,
  );
});
test("Barcode Code 128 terbaca oleh decoder independen dan PDF mempunyai ukuran label yang benar", async () => {
  for (const code of [visible.barcode, "SP-9223372036854775807"]) {
    const png = new PNG(await createSpecimenBarcode(code));
    const rgba = await new Promise<Uint8Array>((resolve) =>
      png.decode(resolve),
    );
    const luminance = new Uint8ClampedArray(png.width * png.height);
    for (let i = 0; i < luminance.length; i++) luminance[i] = rgba[i * 4];
    const bitmap = new BinaryBitmap(
      new HybridBinarizer(
        new RGBLuminanceSource(luminance, png.width, png.height),
      ),
    );
    const result = new MultiFormatReader().decode(
      bitmap,
      new Map([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.CODE_128]]]),
    );
    assert.equal(result.getText(), code);
    assert.equal(result.getBarcodeFormat(), BarcodeFormat.CODE_128);
  }
  const data: SpecimenLabel = await ok(
    "partial",
    "/records/" + record.id + "/specimens/" + visible.id + "/label-data",
  );
  const pdf = await createSpecimenLabelPdf(data, "thermal", 1);
  assert.match(
    pdf.toString("latin1"),
    /\/MediaBox \[0 0 255\.118\d* 170\.078\d*\]/,
  );
});
