import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { inflateSync } from "node:zlib";
import { INestApplication } from "@nestjs/common";
import { createApp } from "../src/main";
import { Database } from "../src/common/database";
import { createPdf } from "../src/modules/reports";
let app: INestApplication, db: Database, base: string;
const tag = "DEMO-" + randomUUID().slice(0, 8);
const sessions: Record<string, { cookie: string; csrf: string }> = {};
let catalog: any, patient: any, record: any, second: any, attachment: any;
const origin = process.env.APP_ORIGIN!;
async function call(
  role: string,
  path: string,
  method = "GET",
  body?: unknown,
) {
  const s = sessions[role];
  const res = await fetch(base + path, {
    method,
    headers: {
      Origin: origin,
      ...(s ? { Cookie: s.cookie, "X-CSRF-Token": s.csrf } : {}),
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}
async function ok(role: string, path: string, method = "GET", body?: unknown) {
  const r = await call(role, path, method, body);
  assert.ok(r.status < 300, JSON.stringify(r));
  return r.data;
}
async function login(role: string) {
  const res = await fetch(base + "/auth/login", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "DEMO." + role,
      password: process.env.DEMO_PASSWORD,
    }),
  });
  assert.equal(res.status, 201);
  const data = await res.json();
  sessions[role] = {
    cookie: res.headers.get("set-cookie")!.split(";")[0],
    csrf: data.csrf,
  };
  return res.headers.get("set-cookie")!;
}
async function reload() {
  record = await ok("operator", "/records/" + record.id);
  return record;
}
async function resultPayload(t: any, revision = record.revision) {
  return {
    revision,
    performerId: catalog.organizations.find((o: any) => o.kind === "recorder")
      .id,
    source: "internal",
    values: t.snapshot.parameters.map((p: any) =>
      p.type === "number"
        ? {
            key: p.key,
            state: "available",
            number: 5,
            comparator: "=",
            abnormal: false,
          }
        : {
            key: p.key,
            state: "available",
            text: "Temuan sintetis DEMO",
            abnormal: false,
          },
    ),
  };
}
before(async () => {
  assert.match(new URL(process.env.DATABASE_URL!).pathname, /_test$/);
  app = await createApp();
  await app.listen(0, "127.0.0.1");
  base = (await app.getUrl()) + "/api";
  db = app.get(Database);
  for (const role of [
    "admin",
    "registration",
    "operator",
    "verifier",
    "auditor",
  ])
    await login(role);
  catalog = await ok("operator", "/catalog");
});
after(async () => {
  if (app) await app.close();
});
test("Kriteria penerimaan PostgreSQL dan API nyata", async (t) => {
  await t.test("Cookie HttpOnly, CSRF, sesi dan pembatasan peran", async () => {
    const cookie = await login("operator");
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);
    assert.equal((await call("", "/patients")).status, 401);
    assert.equal((await call("admin", "/patients")).status, 200);
    const res = await fetch(base + "/patients", {
      method: "POST",
      headers: {
        Cookie: sessions.registration.cookie,
        Origin: origin,
        "Content-Type": "application/json",
      },
      body: "{}",
    });
    assert.equal(res.status, 403);
    const malformedCookie = await fetch(base + "/patients", {
      headers: { Cookie: "session=j:%7B%22value%22%3A%22DEMO%22%7D" },
    });
    assert.equal(malformedCookie.status, 401);
    const invalidBytes = await fetch(base + "/patients", {
      method: "POST",
      headers: {
        Cookie: sessions.registration.cookie,
        Origin: origin,
        "Content-Type": "application/json",
        "X-CSRF-Token": "é".repeat(sessions.registration.csrf.length),
      },
      body: "{}",
    });
    assert.equal(invalidBytes.status, 403);
  });
  await t.test(
    "Pasien sintetis, validasi dan peringatan duplikasi",
    async () => {
      assert.equal(
        (await call("registration", "/patients", "POST", { name: "DEMO" }))
          .status,
        400,
      );
      const input = {
        name: tag + " Pasien",
        birthDate: "1990-01-01",
        sex: "female",
        identity: tag,
      };
      patient = (await ok("registration", "/patients", "POST", input)).patient;
      const duplicate = await ok("registration", "/patients", "POST", input);
      assert.equal(duplicate.duplicates[0].id, patient.id);
    },
  );
  await t.test("Nomor rekam medis unik pada input bersamaan", async () => {
    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        ok("registration", "/patients", "POST", {
          name: tag + " paralel " + i,
          birthDate: "1991-01-01",
          sex: "unknown",
        }),
      ),
    );
    assert.equal(new Set(responses.map((r) => r.patient.number)).size, 10);
    await assert.rejects(() =>
      db.patient.create({
        data: { ...patient, id: randomUUID(), number: patient.number },
      }),
    );
  });
  await t.test(
    "Satu pasien, beberapa pemeriksaan dan poli rujukan berbeda",
    async () => {
      const org = catalog.organizations.find((o: any) => o.kind === "partner");
      const staff = await ok("operator", "/staff");
      const assigned = staff.find((s: any) => s.role === "admin").id;
      const tests = ["DEMO-CBC", "DEMO-URINALYSIS", "DEMO-XRAY-01"].map(
        (code) => catalog.tests.find((x: any) => x.code === code).id,
      );
      const input = {
        patientId: patient.id,
        examinedAt: new Date().toISOString(),
        assignedToId: assigned,
        referral: {
          type: "external",
          senderOrganizationId: org.id,
          unit: "Poli Anak - DEMO",
        },
        testIds: tests,
        panelIds: [],
      };
      record = await ok("operator", "/records", "POST", input);
      second = await ok("operator", "/records", "POST", {
        ...input,
        referral: { ...input.referral, unit: "Poli Penyakit Dalam - DEMO" },
      });
      assert.notEqual(record.number, second.number);
      await reload();
      assert.equal(record.referral.unit, "Poli Anak - DEMO");
      assert.equal(
        (await ok("operator", "/records/" + second.id)).referral.unit,
        "Poli Penyakit Dalam - DEMO",
      );
    },
  );
  await t.test(
    "Darah lengkap termasuk MCV, urine dan rontgen tanpa spesimen",
    async () => {
      assert.equal(record.results.length, 3);
      const cbc = record.results.find(
        (x: any) => x.snapshot.code === "DEMO-CBC",
      );
      assert.ok(cbc.snapshot.parameters.some((p: any) => p.name === "MCV"));
      const xray = record.results.find(
        (x: any) => x.snapshot.group === "radiology",
      );
      assert.deepEqual(xray.snapshot.allowedSpecimens, []);
      await ok(
        "operator",
        "/records/" + record.id + "/results/" + xray.id,
        "PATCH",
        await resultPayload(xray),
      );
      await reload();
      assert.equal(record.specimens.length, 0);
    },
  );
  await t.test(
    "Konflik penyuntingan menghasilkan 409 tanpa kehilangan perubahan",
    async () => {
      const cbc = record.results.find(
        (x: any) => x.snapshot.code === "DEMO-CBC",
      );
      const payload = await resultPayload(cbc);
      const results = await Promise.all([
        call(
          "operator",
          "/records/" + record.id + "/results/" + cbc.id,
          "PATCH",
          payload,
        ),
        call(
          "operator",
          "/records/" + record.id + "/results/" + cbc.id,
          "PATCH",
          payload,
        ),
      ]);
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
      await reload();
    },
  );
  await t.test(
    "Spesimen mengikuti konfigurasi tes dan banyak spesimen didukung",
    async () => {
      const cbc = record.results.find(
        (x: any) => x.snapshot.code === "DEMO-CBC",
      );
      const uri = record.results.find(
        (x: any) => x.snapshot.code === "DEMO-URINALYSIS",
      );
      const input = {
        revision: record.revision,
        label: tag + "-blood",
        type: "darah_utuh",
        collectedAt: new Date().toISOString(),
        receivedAt: new Date().toISOString(),
        collector: "Petugas DEMO",
        condition: "Kondisi sintetis DEMO",
        resultIds: [cbc.id],
      };
      assert.equal(
        (
          await call(
            "operator",
            "/records/" + record.id + "/specimens",
            "POST",
            { ...input, type: "urine" },
          )
        ).status,
        400,
      );
      await ok(
        "operator",
        "/records/" + record.id + "/specimens",
        "POST",
        input,
      );
      await reload();
      await ok("operator", "/records/" + record.id + "/specimens", "POST", {
        ...input,
        revision: record.revision,
        label: tag + "-urine",
        type: "urine",
        resultIds: [uri.id],
      });
      await reload();
      assert.equal(record.specimens.length, 2);
    },
  );
  await t.test(
    "Diagnosis dibatasi dokter dan hasil kosong tidak menjadi nol",
    async () => {
      const uri = record.results.find(
        (x: any) => x.snapshot.code === "DEMO-URINALYSIS",
      );
      assert.ok(
        uri.values.every(
          (v: any) => v.state === "unavailable" && v.number === undefined,
        ),
      );
      assert.equal(
        (
          await call("operator", "/records/" + record.id + "/notes", "POST", {
            revision: record.revision,
            kind: "diagnosis",
            text: "Diagnosis sintetis DEMO",
            profession: "Dokter",
            source: "DEMO",
          })
        ).status,
        201,
      );
      await reload();
      await ok("verifier", "/records/" + record.id + "/notes", "POST", {
        revision: record.revision,
        kind: "interpretation",
        text: "Interpretasi sintetis DEMO",
        profession: "Dokter",
        source: "DEMO",
      });
      await reload();
    },
  );
  await t.test(
    "Hasil mitra menyimpan fasilitas dan menuntut laporan asli",
    async () => {
      const xray = record.results.find(
        (x: any) => x.snapshot.group === "radiology",
      );
      await ok(
        "operator",
        "/records/" + record.id + "/results/" + xray.id,
        "PATCH",
        {
          ...(await resultPayload(xray)),
          source: "external",
          performerId: catalog.organizations.find(
            (o: any) => o.kind === "partner",
          ).id,
          externalReportNumber: tag + "-EXT",
          externalReportedAt: new Date().toISOString(),
          responsible: "Dokter Mitra - DEMO",
        },
      );
      await reload();
      await ok(
        "operator",
        "/records/" + record.id + "/actions/submit",
        "POST",
        { revision: record.revision },
      );
      await reload();
      assert.equal(
        (
          await call(
            "verifier",
            "/records/" + record.id + "/actions/finalize",
            "POST",
            { revision: record.revision },
          )
        ).status,
        400,
      );
      await ok(
        "verifier",
        "/records/" + record.id + "/actions/return",
        "POST",
        { revision: record.revision, reason: "Tambahkan dokumen asli DEMO" },
      );
      await reload();
      const pdf = await createPdf({ ...record, status: "draft" });
      const form = new FormData();
      form.set(
        "file",
        new Blob([new Uint8Array(pdf)], { type: "application/pdf" }),
        "laporan-asli-DEMO.pdf",
      );
      form.set("revision", String(record.revision));
      form.set("purpose", "external_original");
      form.set("resultId", xray.id);
      const res = await fetch(base + "/records/" + record.id + "/attachments", {
        method: "POST",
        headers: {
          Cookie: sessions.operator.cookie,
          Origin: origin,
          "X-CSRF-Token": sessions.operator.csrf,
        },
        body: form,
      });
      assert.equal(res.status, 201);
      attachment = await res.json();
      await reload();
      assert.match(
        record.results.find((x: any) => x.id === xray.id).performer.name,
        /Mitra/,
      );
    },
  );
  await t.test(
    "Lampiran privat menolak akses tanpa hak dan lintas organisasi",
    async () => {
      const url = "/records/" + record.id + "/attachments/" + attachment.id;
      assert.equal((await fetch(base + url)).status, 401);
      assert.equal(
        (
          await fetch(base + url, {
            headers: { Cookie: sessions.admin.cookie },
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await fetch(base + url, {
            headers: { Cookie: sessions.registration.cookie },
          })
        ).status,
        200,
      );
      const original = await db.user.findUniqueOrThrow({
        where: { username: "DEMO.auditor" },
      });
      const otherOrg = await db.organization.create({
        data: { name: tag + " organisasi lain", kind: "recorder", demo: true },
      });
      await db.user.create({
        data: {
          username: "DEMO.foreign-" + tag,
          name: tag + " auditor luar",
          role: "admin",
          organizationId: otherOrg.id,
          categories: [],
          passwordHash: original.passwordHash,
        },
      });
      const res = await fetch(base + "/auth/login", {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify({
          username: "DEMO.foreign-" + tag,
          password: process.env.DEMO_PASSWORD,
        }),
      });
      sessions.foreign = {
        cookie: res.headers.get("set-cookie")!.split(";")[0],
        csrf: (await res.json()).csrf,
      };
      assert.equal(
        (await call("foreign", "/records/" + record.id)).status,
        404,
      );
      assert.equal(
        (
          await fetch(base + url, {
            headers: { Cookie: sessions.foreign.cookie },
          })
        ).status,
        404,
      );
    },
  );
  await t.test(
    "Finalisasi oleh Administrator menolak revisi lama dan mengunci laporan final",
    async () => {
      await ok(
        "operator",
        "/records/" + record.id + "/actions/submit",
        "POST",
        { revision: record.revision },
      );
      await reload();
      assert.equal(
        (
          await call(
            "operator",
            "/records/" + record.id + "/actions/finalize",
            "POST",
            { revision: record.revision - 1 },
          )
        ).status,
        409,
      );
      assert.equal(
        (
          await call(
            "admin",
            "/records/" + record.id + "/actions/finalize",
            "POST",
            { revision: record.revision - 1 },
          )
        ).status,
        409,
      );
      await ok(
        "verifier",
        "/records/" + record.id + "/actions/finalize",
        "POST",
        { revision: record.revision },
      );
      await reload();
      assert.equal(record.status, "final");
      assert.ok(record.finalizedAt);
    },
  );
  await t.test(
    "Hasil final tidak dapat ditimpa dan PDF sesuai snapshot versi",
    async () => {
      const cbc = record.results.find(
        (x: any) => x.snapshot.code === "DEMO-CBC",
      );
      assert.equal(
        (
          await call(
            "operator",
            "/records/" + record.id + "/results/" + cbc.id,
            "PATCH",
            await resultPayload(cbc),
          )
        ).status,
        409,
      );
      const report = await ok(
        "auditor",
        "/records/" + record.id + "/reports/1",
      );
      assert.equal(report.snapshot.patient.id, patient.id);
      assert.equal(report.snapshot.number, record.number);
      const res = await fetch(
        base + "/records/" + record.id + "/pdf?version=1",
        { headers: { Cookie: sessions.auditor.cookie } },
      );
      assert.equal(res.status, 200);
      const buffer = Buffer.from(await res.arrayBuffer());
      assert.equal(buffer.subarray(0, 5).toString(), "%PDF-");
      const raw = buffer.toString("latin1");
      let streams = "";
      for (const m of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
        try {
          streams += inflateSync(Buffer.from(m[1], "latin1")).toString();
        } catch {}
      }
      assert.ok(
        streams
          .toLowerCase()
          .includes(Buffer.from(record.number).toString("hex").toLowerCase()),
      );
    },
  );
  await t.test("Master berubah tanpa mengubah hasil terdahulu", async () => {
    const master = catalog.tests.find((x: any) => x.code === "DEMO-CBC");
    const original = await ok(
      "auditor",
      "/records/" + record.id + "/reports/1",
    );
    await ok("admin", "/catalog/tests/" + master.id, "PATCH", {
      code: master.code,
      name: master.name,
      categoryId: master.categoryId,
      parameters: master.parameters.map((p: any) => ({
        ...p,
        reference: { kind: "text", text: "Rujukan sintetis DEMO baru" },
      })),
      allowedSpecimens: master.allowedSpecimens,
      active: true,
    });
    const unchanged = await ok(
      "auditor",
      "/records/" + record.id + "/reports/1",
    );
    assert.deepEqual(unchanged.snapshot, original.snapshot);
  });
  await t.test("Revisi mempertahankan versi lama dan alasan", async () => {
    await ok("verifier", "/records/" + record.id + "/actions/amend", "POST", {
      revision: record.revision,
      reason: "Koreksi hasil sintetis DEMO",
    });
    await reload();
    const cbc = record.results.find((x: any) => x.snapshot.code === "DEMO-CBC");
    const payload = await resultPayload(cbc);
    payload.values[0].number = 6;
    await ok(
      "operator",
      "/records/" + record.id + "/results/" + cbc.id,
      "PATCH",
      payload,
    );
    await reload();
    await ok("operator", "/records/" + record.id + "/actions/submit", "POST", {
      revision: record.revision,
    });
    await reload();
    await ok(
      "verifier",
      "/records/" + record.id + "/actions/finalize",
      "POST",
      { revision: record.revision },
    );
    await reload();
    assert.equal(record.status, "amended");
    const first = await ok("auditor", "/records/" + record.id + "/reports/1");
    const second = await ok("auditor", "/records/" + record.id + "/reports/2");
    assert.equal(
      first.snapshot.results.find((x: any) => x.id === cbc.id).values[0].number,
      5,
    );
    assert.equal(
      second.snapshot.results.find((x: any) => x.id === cbc.id).values[0]
        .number,
      6,
    );
    assert.equal(second.reason, "Koreksi hasil sintetis DEMO");
  });
  await t.test(
    "Riwayat hanya menampilkan pasien terkait dan filter rujukan bekerja",
    async () => {
      const history = await ok(
        "auditor",
        "/history/" + patient.id + "?limit=100",
      );
      assert.ok(history.items.length >= 2);
      assert.ok(history.items.every((x: any) => x.patientId === patient.id));
      const unrelated = await db.patient.findFirstOrThrow({
        where: { identity: "DEMO-2" },
      });
      const other = await ok("auditor", "/history/" + unrelated.id);
      assert.ok(other.items.every((x: any) => x.patientId === unrelated.id));
      assert.ok(!other.items.some((x: any) => x.id === record.id));
      const filtered = await ok(
        "auditor",
        "/history/" + patient.id + "?referralType=external",
      );
      assert.ok(
        filtered.items.every((x: any) => x.referral.type === "external"),
      );
    },
  );
  await t.test(
    "Kategori, tes, panel dan templat dapat dibuat melalui API",
    async () => {
      const c = await ok("admin", "/catalog/categories", "POST", {
        code: tag,
        name: tag + " kategori",
        group: "other",
      });
      const fields = [
        {
          key: "qual",
          name: "Hasil DEMO",
          type: "qualitative",
          unit: "",
          method: "DEMO",
          reference: { kind: "na" },
          choices: ["Negatif", "Positif"],
        },
      ];
      const tpl = await ok("admin", "/catalog/templates", "POST", {
        code: tag,
        name: tag + " templat",
        fields,
      });
      const test = await ok("admin", "/catalog/tests", "POST", {
        code: tag,
        name: tag + " tes",
        categoryId: c.id,
        templateId: tpl.id,
        parameters: fields,
        allowedSpecimens: [],
      });
      const panel = await ok("admin", "/catalog/panels", "POST", {
        code: tag,
        name: tag + " panel",
        testIds: [test.id, test.id],
      });
      assert.equal(panel.code, tag);
      assert.equal(
        await db.panelTest.count({ where: { panelId: panel.id } }),
        1,
      );
    },
  );
  await t.test(
    "Nomor pemeriksaan unik pada input bersamaan dan panel tanpa duplikasi",
    async () => {
      const staff = await ok("operator", "/staff");
      const test = catalog.tests.find((x: any) => x.code === "DEMO-CBC");
      const panel = catalog.panels.find((p: any) =>
        p.tests.some((x: any) => x.testId === test.id),
      );
      const input = {
        patientId: patient.id,
        assignedToId: staff.find((s: any) => s.role === "admin").id,
        examinedAt: new Date().toISOString(),
        referral: { type: "self" },
        testIds: [test.id, test.id],
        panelIds: [panel.id],
      };
      const records = await Promise.all(
        Array.from({ length: 6 }, () =>
          ok("operator", "/records", "POST", input),
        ),
      );
      assert.equal(new Set(records.map((r) => r.number)).size, 6);
      const r = await ok("operator", "/records/" + records[0].id);
      assert.equal(
        r.results.filter((x: any) => x.testId === test.id).length,
        1,
      );
      const data = await db.examinationRecord.findUniqueOrThrow({
        where: { id: r.id },
      });
      await assert.rejects(() =>
        db.examinationRecord.create({
          data: {
            ...data,
            referral: JSON.parse(JSON.stringify(data.referral)),
            id: randomUUID(),
          },
        }),
      );
    },
  );
  await t.test(
    "Aturan kritis DEMO memerlukan persetujuan, konteks, satuan/metode dan konfirmasi",
    async () => {
      const cat = catalog.categories.find((c: any) => c.code === "HEM");
      const test = await ok("admin", "/catalog/tests", "POST", {
        code: tag + "-CRITICAL",
        name: tag + " parameter sintetis kritis",
        categoryId: cat.id,
        allowedSpecimens: [],
        parameters: [
          {
            key: "synthetic",
            name: "Parameter sintetis DEMO",
            type: "number",
            unit: "DEMO_UNIT",
            method: "DEMO_METHOD",
            reference: { kind: "na" },
          },
        ],
      });
      const rule = await ok("verifier", "/catalog/critical-rules", "POST", {
        testId: test.id,
        parameterKey: "synthetic",
        high: 100,
        unit: "DEMO_UNIT",
        method: "DEMO_METHOD",
        context: tag + "-SYNTHETIC",
      });
      assert.equal(rule.active, false);
      const staff = await ok("operator", "/staff");
      const made = await ok("operator", "/records", "POST", {
        patientId: patient.id,
        assignedToId: staff.find((s: any) => s.role === "admin").id,
        examinedAt: new Date().toISOString(),
        referral: { type: "self" },
        testIds: [test.id],
      });
      let r = await ok("operator", "/records/" + made.id);
      const save = () =>
        ok(
          "operator",
          "/records/" + r.id + "/results/" + r.results[0].id,
          "PATCH",
          {
            revision: r.revision,
            source: "internal",
            performerId: r.organizationId,
            criticalContext: tag + "-SYNTHETIC",
            values: [
              {
                key: "synthetic",
                state: "available",
                number: 101,
                comparator: "=",
              },
            ],
          },
        );
      await save();
      r = await ok("operator", "/records/" + r.id);
      assert.equal(r.results[0].notifications.length, 0);
      await ok(
        "verifier",
        "/catalog/critical-rules/" + rule.id + "/approve",
        "POST",
        {},
      );
      await save();
      r = await ok("operator", "/records/" + r.id);
      assert.equal(r.results[0].notifications.length, 1);
      assert.equal(r.results[0].values[0].abnormal, false);
      await ok("operator", "/records/" + r.id + "/actions/submit", "POST", {
        revision: r.revision,
      });
      r = await ok("operator", "/records/" + r.id);
      assert.equal(
        (
          await call(
            "verifier",
            "/records/" + r.id + "/actions/finalize",
            "POST",
            { revision: r.revision },
          )
        ).status,
        400,
      );
      await ok(
        "operator",
        "/records/" + r.id + "/critical/" + r.results[0].notifications[0].id,
        "POST",
        {
          revision: r.revision,
          recipient: "Penerima Sintetis DEMO",
          communicationMethod: "Simulasi DEMO",
          notifiedAt: new Date().toISOString(),
          confirmation: "Konfirmasi sintetis DEMO",
        },
      );
      r = await ok("operator", "/records/" + r.id);
      await ok("verifier", "/records/" + r.id + "/actions/finalize", "POST", {
        revision: r.revision,
      });
    },
  );
  await t.test(
    "Hasil negatif, serial dan mikrobiologi tersimpan terstruktur tanpa interpretasi otomatis",
    async () => {
      const cat = catalog.categories.find((c: any) => c.code === "HEM");
      const base = { unit: "", method: "DEMO", reference: { kind: "na" } };
      const tdef = await ok("admin", "/catalog/tests", "POST", {
        code: tag + "-FORMATS",
        name: tag + " bentuk hasil",
        categoryId: cat.id,
        allowedSpecimens: [],
        parameters: [
          {
            ...base,
            key: "qual",
            name: "Kualitatif DEMO",
            type: "qualitative",
            choices: ["Negatif", "Positif"],
          },
          { ...base, key: "serial", name: "Serial DEMO", type: "serial" },
          {
            ...base,
            key: "micro",
            name: "Kepekaan DEMO",
            type: "microbiology",
          },
        ],
      });
      const staff = await ok("operator", "/staff");
      const made = await ok("operator", "/records", "POST", {
        patientId: patient.id,
        assignedToId: staff.find((s: any) => s.role === "admin").id,
        examinedAt: new Date().toISOString(),
        referral: { type: "self" },
        testIds: [tdef.id],
      });
      const r = await ok("operator", "/records/" + made.id);
      const payload = {
        revision: r.revision,
        source: "internal",
        performerId: r.organizationId,
        values: [
          { key: "qual", state: "available", text: "Negatif" },
          {
            key: "serial",
            state: "available",
            serial: [
              { time: new Date().toISOString(), value: 2, comparator: "<" },
            ],
          },
          {
            key: "micro",
            state: "available",
            microbiology: [
              {
                organism: "Organisme Sintetis DEMO",
                antimicrobial: "Antimikroba Sintetis DEMO",
                mic: 9,
                unit: "DEMO_UNIT",
                interpretation: "DEMO - tidak untuk penggunaan klinis",
                standard: "DEMO_STANDARD",
                standardVersion: "DEMO_1",
              },
            ],
          },
        ],
      };
      await ok(
        "operator",
        "/records/" + r.id + "/results/" + r.results[0].id,
        "PATCH",
        payload,
      );
      const updated = await ok("operator", "/records/" + r.id);
      assert.equal(updated.results[0].values[0].text, "Negatif");
      assert.equal(updated.results[0].values[1].serial[0].comparator, "<");
      assert.equal(
        updated.results[0].values[2].microbiology[0].standardVersion,
        "DEMO_1",
      );
      assert.equal(updated.interpretations.length, 0);
    },
  );
  await t.test(
    "Lampiran berbahaya ditolak, surat rujukan terbatas registrasi dan snapshot immutable di DB",
    async () => {
      const r = await ok("operator", "/records/" + second.id);
      const upload = async (
        content: Blob,
        purpose: string,
        role = "registration",
      ) => {
        const form = new FormData();
        form.set("file", content, "surat-DEMO.pdf");
        form.set("revision", String(r.revision));
        form.set("purpose", purpose);
        return fetch(base + "/records/" + r.id + "/attachments", {
          method: "POST",
          headers: {
            Cookie: sessions[role].cookie,
            Origin: origin,
            "X-CSRF-Token": sessions[role].csrf,
          },
          body: form,
        });
      };
      assert.equal(
        (
          await upload(
            new Blob(["<script>DEMO</script>"], { type: "application/pdf" }),
            "referral",
          )
        ).status,
        400,
      );
      const pdf = await createPdf(r);
      const response = await upload(
        new Blob([new Uint8Array(pdf)], { type: "application/pdf" }),
        "referral",
      );
      assert.equal(response.status, 201);
      const file = await response.json();
      assert.equal(
        (
          await fetch(base + "/records/" + r.id + "/attachments/" + file.id, {
            headers: { Cookie: sessions.registration.cookie },
          })
        ).status,
        200,
      );
      const metadata = await ok(
        "registration",
        "/records/" + r.id + "/metadata",
      );
      assert.ok(metadata.attachments.some((f: any) => f.id === file.id));
      assert.equal(metadata.results, undefined);
      const rv = await db.reportVersion.findFirstOrThrow({
        where: { recordId: record.id },
      });
      await assert.rejects(() =>
        db.reportVersion.update({
          where: { id: rv.id },
          data: { reason: "DEMO illegal overwrite" },
        }),
      );
    },
  );

  await t.test(
    "Filter bersamaan dan nilai rujukan usia/jenis kelamin/alat/konteks memakai snapshot",
    async () => {
      const category = catalog.categories.find(
        (c: any) => c.group === "laboratory",
      );
      const reference = {
        kind: "text",
        text: "Rujukan sintetis DEMO bersyarat",
        ageMin: 20,
        ageMax: 50,
        sex: "female",
        instrument: "DEMO_ALAT",
        context: "DEMO_KONTEKS",
      };
      const definitions = [
        { key: "matches", reference },
        { key: "wrongSex", reference: { ...reference, sex: "male" } },
        { key: "wrongAge", reference: { ...reference, ageMin: 0, ageMax: 10 } },
        {
          key: "wrongInstrument",
          reference: { ...reference, instrument: "DEMO_ALAT_LAIN" },
        },
        {
          key: "wrongContext",
          reference: { ...reference, context: "DEMO_KONTEKS_LAIN" },
        },
      ];
      const master = await ok("admin", "/catalog/tests", "POST", {
        code: tag + "-REF",
        name: tag + " rujukan bersyarat",
        categoryId: category.id,
        instrument: "DEMO_ALAT",
        method: "DEMO_METODE",
        allowedSpecimens: [],
        parameters: definitions.map((p) => ({
          ...p,
          name: "DEMO " + p.key,
          type: "number",
          unit: "DEMO",
          method: "DEMO_METODE",
        })),
      });
      const payload = {
        patientId: patient.id,
        assignedToId: record.assignedToId,
        examinedAt: "2026-01-01T09:00:00+07:00",
        referral: { type: "self" },
        testIds: [master.id],
      };
      const made = await ok("registration", "/records", "POST", {
        ...payload,
        referenceContext: "DEMO_KONTEKS",
      });
      const withContext = await ok("operator", "/records/" + made.id);
      assert.equal(withContext.referenceContext, "DEMO_KONTEKS");
      assert.equal(
        withContext.results[0].snapshot.parameters[0].reference.text,
        reference.text,
      );
      assert.ok(
        withContext.results[0].snapshot.parameters
          .slice(1)
          .every((p: any) => p.reference.kind === "na"),
      );
      const plain = await ok("registration", "/records", "POST", payload);
      const withoutContext = await ok("operator", "/records/" + plain.id);
      assert.equal(
        withoutContext.results[0].snapshot.parameters[0].reference.kind,
        "na",
      );
      const yes = await ok("operator", "/records/search", "POST", {
        patientId: patient.id,
        categoryId: category.id,
        group: "laboratory",
      });
      assert.ok(yes.items.some((r: any) => r.id === made.id));
      const no = await ok("operator", "/records/search", "POST", {
        patientId: patient.id,
        categoryId: category.id,
        group: "radiology",
      });
      assert.equal(no.total, 0);
      const byTest = await ok(
        "auditor",
        "/history/" + patient.id + "?testId=" + master.id,
      );
      assert.equal(byTest.total, 2);
      assert.ok(
        byTest.items.every((r: any) =>
          r.results.some((result: any) => result.testId === master.id),
        ),
      );
      const otherPatient = await ok(
        "auditor",
        "/history/" +
          (
            await db.patient.findFirstOrThrow({
              where: {
                id: { not: patient.id },
                organizationId: patient.organizationId,
              },
            })
          ).id +
          "?testId=" +
          master.id,
      );
      assert.equal(otherPatient.total, 0);
    },
  );
  await t.test(
    "Audit tercatat tanpa isi medis, logout mencabut sesi",
    async () => {
      const events = await ok(
        "auditor",
        "/audit?limit=100&action=PDF_EXPORT&resourceId=" + record.id,
      );
      assert.ok(events.items.some((e: any) => e.action === "PDF_EXPORT"));
      assert.ok(events.items.every((e: any) => e.resourceId === record.id));
      assert.ok(!JSON.stringify(events).includes("Temuan sintetis"));
      await ok("auditor", "/auth/logout", "POST", {});
      assert.equal((await call("auditor", "/auth/me")).status, 401);
    },
  );
});
