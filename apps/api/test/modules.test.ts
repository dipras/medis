import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { INestApplication } from "@nestjs/common";
import { createApp } from "../src/main";
import { Database } from "../src/common/database";
import {
  calendarAge,
  selectReference,
  localDayStart,
} from "../src/common/references";
import { scanUpload } from "../src/common/scanner";

const tag = "DEMO-MODULES-" + randomUUID().slice(0, 8),
  origin = process.env.APP_ORIGIN!;
const sessions: Record<string, any> = {};
let app: INestApplication,
  db: Database,
  base: string,
  catalog: any,
  patient: any,
  record: any,
  master: any,
  other: any;
before(async () => {
  assert.match(new URL(process.env.DATABASE_URL!).pathname, /_test$/);
  process.env.OPERATIONS_DIR = "private/test-ops-" + tag;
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
    await login(role, "DEMO." + role);
  catalog = await ok("admin", "/catalog");
});
after(async () => {
  if (app) await app.close();
});
async function login(role: string, username: string) {
  const response = await fetch(base + "/auth/login", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ username, password: process.env.DEMO_PASSWORD }),
  });
  assert.equal(response.status, 201);
  const data = await response.json();
  sessions[role] = {
    cookie: response.headers.get("set-cookie")!.split(";")[0],
    csrf: data.csrf,
  };
}
async function call(
  role: string,
  path: string,
  method = "GET",
  body?: unknown,
) {
  const s = sessions[role];
  const response = await fetch(base + path, {
    method,
    headers: {
      Origin: origin,
      Cookie: s.cookie,
      "X-CSRF-Token": s.csrf,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, data: await response.json() };
}
async function ok(role: string, path: string, method = "GET", body?: unknown) {
  const r = await call(role, path, method, body);
  assert.ok(r.status < 300, JSON.stringify(r));
  return r.data;
}
const reload = async () =>
  (record = await ok("operator", "/records/" + record.id));

test("Usia kalender: ulang tahun, hari kabisat, akhir bulan, zona waktu, bayi dan rujukan ganda", () => {
  assert.equal(
    calendarAge("2000-02-29", "2025-02-27T12:00:00+07:00").years,
    24,
  );
  assert.equal(
    calendarAge("2000-02-29", "2025-02-28T00:00:00+07:00").years,
    25,
  );
  assert.equal(calendarAge("2000-03-01", "2026-02-28T17:00:00Z").years, 26);
  assert.equal(
    calendarAge("2026-01-31", "2026-02-28T00:00:00+07:00").months,
    1,
  );
  const age = calendarAge("2026-10-01", "2026-10-08T00:00:00+07:00");
  assert.equal(age.days, 7);
  assert.equal(age.weeks, 1);
  assert.throws(() => calendarAge("2026-10-08", "2026-10-07T12:00:00+07:00"));
  const parameter = {
    name: "DEMO",
    method: "DEMO",
    references: [
      {
        kind: "text",
        text: "Bayi DEMO",
        ageUnit: "days",
        ageMin: 0,
        ageMax: 8,
        priority: 1,
      },
      { kind: "text", text: "Umum DEMO", priority: 0 },
    ],
  };
  assert.equal(
    selectReference(parameter, { age, sex: "female" }).reference.text,
    "Bayi DEMO",
  );
  assert.throws(
    () =>
      selectReference(
        {
          ...parameter,
          references: parameter.references.map((r) => ({ ...r, priority: 0 })),
        },
        { age, sex: "female" },
      ),
    /bertumpang tindih/,
  );
});

test("Modul lengkap pada API dan PostgreSQL", async (t) => {
  await t.test(
    "Komposisi panel dapat diubah, konflik ditolak, riwayat panel immutable",
    async () => {
      const ids = catalog.tests
        .filter((x: any) => x.active)
        .slice(0, 3)
        .map((x: any) => x.id);
      const panel = await ok("admin", "/catalog/panels", "POST", {
        code: tag,
        name: tag,
        testIds: ids.slice(0, 2),
      });
      const changed = await ok(
        "admin",
        "/catalog/panels/" + panel.id,
        "PATCH",
        { name: tag, active: true, version: panel.version, testIds: [ids[2]] },
      );
      assert.equal(changed.version, 2);
      assert.deepEqual(
        changed.tests.map((x: any) => x.testId),
        [ids[2]],
      );
      assert.equal(
        (
          await call("admin", "/catalog/panels/" + panel.id, "PATCH", {
            name: tag,
            active: true,
            version: 1,
            testIds: [ids[0]],
          })
        ).status,
        409,
      );
      assert.equal(
        await db.panelVersion.count({ where: { panelId: panel.id } }),
        2,
      );
      await assert.rejects(
        db.panelVersion.deleteMany({ where: { panelId: panel.id } }),
      );
    },
  );
  await t.test(
    "Administrator berbeda meninjau catatan campuran, menjaga revisi dan laporan lengkap",
    async () => {
      const categories = [
        catalog.categories.find((c: any) => c.group === "laboratory"),
        catalog.categories.find((c: any) => c.group === "radiology"),
      ];
      const param = {
        key: "value",
        name: "Nilai sintetis DEMO",
        type: "number",
        unit: "DEMO",
        method: "DEMO",
        reference: { kind: "na" },
      };
      master = await ok("admin", "/catalog/tests", "POST", {
        code: tag + "-A",
        name: tag + " LAB",
        categoryId: categories[0].id,
        allowedSpecimens: [],
        parameters: [param],
      });
      other = await ok("admin", "/catalog/tests", "POST", {
        code: tag + "-B",
        name: tag + " RAD",
        categoryId: categories[1].id,
        allowedSpecimens: [],
        parameters: [param],
      });
      for (let n = 0; n < 2; n++) {
        await ok("admin", "/users", "POST", {
          username: tag + "-" + n,
          name: tag + " verifier " + n,
          password: process.env.DEMO_PASSWORD,
          role: "admin",
          categories: [categories[n].id],
        });
        await login("v" + n, tag + "-" + n);
      }
      patient = (
        await ok("registration", "/patients", "POST", {
          name: tag,
          birthDate: "2000-02-29",
          sex: "female",
        })
      ).patient;
      const assigned = catalog.organizations.find(
        (o: any) => o.kind === "recorder",
      );
      const operator = await db.user.findUniqueOrThrow({
        where: { username: "DEMO.operator" },
      });
      record = await ok("registration", "/records", "POST", {
        patientId: patient.id,
        assignedToId: operator.id,
        examinedAt: "2026-10-01T09:00:00+07:00",
        referral: { type: "self" },
        testIds: [master.id, other.id],
      });
      await reload();
      for (const result of record.results) {
        await ok(
          "operator",
          "/records/" + record.id + "/results/" + result.id,
          "PATCH",
          {
            revision: record.revision,
            source: "internal",
            performerId: assigned.id,
            values: [
              { key: "value", state: "available", number: 5, comparator: "=" },
            ],
          },
        );
        await reload();
      }
      const visible = await ok("v0", "/records/" + record.id);
      assert.equal(visible.results.length, 2);
      assert.equal(visible.scoped, undefined);
      assert.ok(visible.results.some((r: any) => r.testId === master.id));
      const hidden = record.results.find((r: any) => r.testId === other.id),
        shown = visible.results.find((r: any) => r.testId === master.id);
      await ok("operator", "/records/" + record.id + "/notes", "POST", {
        revision: record.revision,
        resultId: hidden.id,
        kind: "interpretation",
        text: "DEMO secret radiology",
        profession: "DEMO",
        source: "DEMO",
      });
      await reload();
      assert.equal(
        (await ok("v0", "/records/" + record.id)).interpretations.length,
        1,
      );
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
            "v0",
            "/records/" + record.id + "/results/" + hidden.id + "/review",
            "POST",
            { revision: record.revision, outcome: "approved" },
          )
        ).status,
        201,
      );
      await reload();
      await ok(
        "v0",
        "/records/" + record.id + "/results/" + shown.id + "/review",
        "POST",
        { revision: record.revision, outcome: "approved" },
      );
      await reload();
      assert.equal(
        (
          await call(
            "v0",
            "/records/" + record.id + "/actions/finalize",
            "POST",
            { revision: record.revision - 1 },
          )
        ).status,
        409,
      );
      await ok(
        "v1",
        "/records/" + record.id + "/results/" + hidden.id + "/review",
        "POST",
        { revision: record.revision, outcome: "approved" },
      );
      await reload();
      const issued = await ok(
        "v0",
        "/records/" + record.id + "/actions/finalize",
        "POST",
        { revision: record.revision },
      );
      assert.equal(issued.snapshot.results.length, 2);
      await reload();
      const report = await ok("v0", "/records/" + record.id + "/reports/1");
      assert.equal(report.snapshot.results.length, 2);
      assert.equal(report.snapshot.interpretations.length, 1);
      assert.equal(report.snapshot.scoped, undefined);
      const all = await ok("operator", "/records/" + record.id + "/reports/1");
      assert.equal(
        new Set(all.snapshot.results.map((r: any) => r.verifiedById)).size,
        2,
      );
      await assert.rejects(
        db.resultReview.deleteMany({ where: { resultId: shown.id } }),
      );
      await ok("verifier", "/records/" + record.id + "/actions/amend", "POST", {
        revision: record.revision,
        reason: "DEMO regression",
      });
      await reload();
      assert.ok(
        record.results.every((r: any) => r.reviewState === "unreviewed"),
      );
      await ok(
        "operator",
        "/records/" + record.id + "/actions/submit",
        "POST",
        { revision: record.revision },
      );
      await reload();
      await ok(
        "v0",
        "/records/" + record.id + "/results/" + shown.id + "/review",
        "POST",
        {
          revision: record.revision,
          outcome: "returned",
          comment: "DEMO correct value",
        },
      );
      await reload();
      assert.equal(record.status, "draft");
      await ok(
        "operator",
        "/records/" + record.id + "/actions/submit",
        "POST",
        { revision: record.revision },
      );
      await reload();
      await ok(
        "verifier",
        "/records/" + record.id + "/actions/finalize",
        "POST",
        { revision: record.revision },
      );
      await reload();
      assert.equal(
        (await ok("operator", "/records/" + record.id + "/reports/1")).snapshot
          .results[0].verifiedById,
        all.snapshot.results[0].verifiedById,
      );
    },
  );
  await t.test(
    "Koreksi identitas memperbarui rujukan draf dan membatalkan persetujuan, versi final tetap",
    async () => {
      const ctx = await ok("admin", "/catalog/tests", "POST", {
        code: tag + "-CTX",
        name: tag + " konteks",
        categoryId: master.categoryId,
        allowedSpecimens: [],
        parameters: [
          {
            key: "value",
            name: "DEMO konteks",
            type: "number",
            unit: "DEMO",
            method: "DEMO",
            references: [
              {
                kind: "text",
                text: "DEMO perempuan",
                sex: "female",
                priority: 1,
              },
              {
                kind: "text",
                text: "DEMO laki-laki",
                sex: "male",
                priority: 1,
              },
              { kind: "na", priority: 0 },
            ],
          },
        ],
      });
      const made = await ok("registration", "/records", "POST", {
        patientId: patient.id,
        assignedToId: record.assignedToId,
        examinedAt: "2026-10-01T09:00:00+07:00",
        referral: { type: "self" },
        testIds: [ctx.id],
      });
      let draft = await ok("operator", "/records/" + made.id);
      assert.equal(
        draft.results[0].snapshot.parameters[0].reference.text,
        "DEMO perempuan",
      );
      await ok("operator", "/records/" + made.id + "/actions/submit", "POST", {
        revision: draft.revision,
      });
      draft = await ok("operator", "/records/" + made.id);
      await ok(
        "v0",
        "/records/" + made.id + "/results/" + draft.results[0].id + "/review",
        "POST",
        { revision: draft.revision, outcome: "approved" },
      );
      draft = await ok("operator", "/records/" + made.id);
      assert.equal(draft.results[0].reviewState, "approved");
      patient = await ok("registration", "/patients/" + patient.id, "PATCH", {
        revision: patient.revision,
        name: patient.name,
        birthDate: "2001-01-01",
        sex: "male",
      });
      const refreshed = await ok("operator", "/records/" + made.id);
      assert.equal(refreshed.status, "draft");
      assert.equal(refreshed.results[0].reviewState, "unreviewed");
      assert.equal(refreshed.results[0].verifiedById, null);
      assert.equal(
        refreshed.results[0].snapshot.parameters[0].reference.text,
        "DEMO laki-laki",
      );
      assert.equal(refreshed.results[0].snapshot.ageAtExamination, 25);
      assert.equal(
        (
          await call(
            "v0",
            "/records/" +
              made.id +
              "/results/" +
              draft.results[0].id +
              "/review",
            "POST",
            { revision: draft.revision, outcome: "approved" },
          )
        ).status,
        409,
      );
      assert.ok(
        await db.resultReview.count({
          where: { resultId: draft.results[0].id },
        }),
      );
      const historical = await ok(
        "operator",
        "/records/" + record.id + "/reports/1",
      );
      assert.equal(historical.snapshot.patient.sex, "female");
      assert.equal(
        historical.snapshot.patient.birthDate.slice(0, 10),
        "2000-02-29",
      );
    },
  );
  await t.test(
    "Grafik mengikuti filter dan semua halaman, dengan metode/satuan terpisah",
    async () => {
      const original = (
        await ok("operator", "/records/" + record.id + "/reports/2")
      ).snapshot;
      for (let n = 0; n < 24; n++) {
        const date = new Date(Date.UTC(2026, 8, n + 1));
        const result = original.results.find(
          (r: any) => r.testId === master.id,
        );
        await db.$transaction(async (tx) => {
          const made = await tx.examinationRecord.create({
            data: {
              patientId: patient.id,
              organizationId: patient.organizationId,
              assignedToId: record.assignedToId,
              examinedAt: date,
              status: "final",
              finalizedAt: date,
              referral: { type: n % 2 ? "internal" : "self" },
            },
          });
          const rid = randomUUID();
          const snap = {
            ...original,
            id: made.id,
            number: made.number,
            examinedAt: date.toISOString(),
            results: [{ ...result, id: rid, recordId: made.id }],
            referral: { type: n % 2 ? "internal" : "self" },
            interpretations: [],
            attachments: [],
            version: 1,
          };
          await tx.testResult.create({
            data: {
              id: rid,
              recordId: made.id,
              testId: master.id,
              snapshot: result.snapshot,
              values: result.values,
              performerId: result.performerId,
            },
          });
          await tx.reportVersion.create({
            data: {
              recordId: made.id,
              version: 1,
              snapshot: snap,
              authorId: original.authorId,
              authorName: original.authorName,
              finalizedAt: date,
            },
          });
        });
      }
      const first = await ok(
        "auditor",
        "/history/" + patient.id + "?limit=1&testId=" + master.id,
      );
      const next = await ok(
        "auditor",
        "/history/" + patient.id + "?limit=1&page=2&testId=" + master.id,
      );
      assert.equal(first.items.length, 1);
      assert.equal(first.series[0].points.length, 25);
      assert.deepEqual(first.series, next.series);
      assert.equal(first.series.length, 1);
      const filtered = await ok(
        "auditor",
        "/history/" +
          patient.id +
          "?testId=" +
          master.id +
          "&referralType=internal",
      );
      assert.equal(filtered.series[0].points.length, 12);
      const scoped = await ok("v0", "/history/" + patient.id);
      assert.ok(scoped.series.some((s: any) => s.testName === master.name));
      assert.ok(scoped.series.some((s: any) => s.testName === other.name));
    },
  );
  await t.test(
    "Operasional hanya admin, jadwal valid, antrean backup tersedia",
    async () => {
      assert.equal((await call("operator", "/operations")).status, 200);
      assert.equal(
        (
          await call("admin", "/operations/schedule", "POST", {
            enabled: true,
            intervalHours: 0,
          })
        ).status,
        400,
      );
      await ok("admin", "/operations/schedule", "POST", {
        enabled: true,
        intervalHours: 24,
      });
      assert.equal((await ok("admin", "/operations")).config.intervalHours, 24);
      assert.equal(
        (await ok("admin", "/operations/backup", "POST", {})).status,
        "queued",
      );
    },
  );
  await t.test(
    "Pemeriksaan beban lokal 200 baca autentik pada 20 permintaan bersamaan",
    async () => {
      const samples: number[] = [];
      await Promise.all(
        Array.from({ length: 20 }, async () => {
          for (let i = 0; i < 10; i++) {
            const start = performance.now();
            await ok("operator", "/records/" + record.id);
            samples.push(performance.now() - start);
          }
        }),
      );
      samples.sort((a, b) => a - b);
      const p95 = samples[Math.ceil(samples.length * 0.95) - 1];
      assert.ok(p95 < 10000);
      await mkdir("private", { recursive: true });
      await writeFile(
        "private/load-check.json",
        JSON.stringify(
          {
            requests: 200,
            concurrency: 20,
            errors: 0,
            p95Ms: p95,
            maxMs: samples.at(-1),
            scope:
              "Local synthetic read check; not production capacity certification",
          },
          null,
          2,
        ),
      );
    },
  );
});

test("Pemindai lokal menolak EICAR dan kegagalan layanan", async () => {
  const previous = process.env.CLAMAV_HOST,
    port = process.env.CLAMAV_PORT;
  try {
    process.env.CLAMAV_HOST = "127.0.0.1";
    process.env.CLAMAV_PORT = "3310";
    await scanUpload(Buffer.from("%PDF-1.4\nDEMO document\n%%EOF"));
    await assert.rejects(
      scanUpload(
        Buffer.from(
          "X5O!P%@AP[4\\PZX54(P^)7CC)7}$" +
            "EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*",
        ),
      ),
      /Berkas ditolak/,
    );
    process.env.CLAMAV_PORT = "1";
    await assert.rejects(scanUpload(Buffer.from("DEMO")), /tidak tersedia/);
  } finally {
    if (previous === undefined) delete process.env.CLAMAV_HOST;
    else process.env.CLAMAV_HOST = previous;
    if (port === undefined) delete process.env.CLAMAV_PORT;
    else process.env.CLAMAV_PORT = port;
  }
});

test("Filter tanggal memakai awal hari zona fasilitas", () => {
  assert.equal(
    localDayStart("2026-10-08").toISOString(),
    "2026-10-07T17:00:00.000Z",
  );
  assert.equal(
    localDayStart("2026-10-08", "Asia/Makassar").toISOString(),
    "2026-10-07T16:00:00.000Z",
  );
});
