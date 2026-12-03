import "dotenv/config";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const batch = "DEMO50-PEMERIKSAAN-20261127";
const patientBatch = "DEMO50-20261127-";
const dryRun = process.argv.includes("--dry-run");
assert.ok(process.argv.slice(2).every((arg) => arg === "--dry-run"));
assert.notEqual(process.env.NODE_ENV, "production");
const origin = process.env.DOCKER_APP_ORIGIN ?? "http://localhost:8080";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(origin).hostname));
const databaseUrl = new URL(process.env.DATABASE_URL);
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(databaseUrl.hostname));
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl.toString() }),
});
const digest = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const round = (value, digits = 1) => Number(value.toFixed(digits));
const packages = [
  ["DEMO-CBC", "DEMO-GLU-01"],
  ["DEMO-CBC", "DEMO-URINALYSIS"],
  ["DEMO-CBC", "DEMO-XRAY-01"],
  ["DEMO-CBC", "DEMO-VITAL"],
  ["DEMO-CBC", "DEMO-URINALYSIS", "DEMO-VITAL"],
];

function valuesFor(result, index, patient) {
  const code = result.snapshot.code;
  const hb = round(11.5 + (index % 15) * 0.2);
  const hct = round(hb * 3);
  const rbc = round(4 + (index % 10) * 0.1);
  const age = result.snapshot.ageAtExamination;
  const numbers =
    code === "DEMO-CBC"
      ? {
          hb,
          hct,
          rbc,
          wbc: round(5 + (index % 15) * 0.3),
          plt: 180 + (index % 15) * 10,
          mcv: round((hct * 10) / rbc),
          mch: round((hb * 10) / rbc),
          mchc: round((hb * 100) / hct),
          rdw: round(12 + (index % 6) * 0.3),
        }
      : code === "DEMO-URINALYSIS"
        ? {
            p2: round(1.01 + (index % 6) * 0.002, 3),
            p3: round(5.5 + (index % 4) * 0.5),
          }
        : code === "DEMO-GLU-01"
          ? {
              value: 85 + (index % 10) * 4,
            }
          : code === "DEMO-VITAL"
            ? {
                systolic: (age < 12 ? 96 : 112) + (index % 8) * 2,
                diastolic: (age < 12 ? 60 : 70) + (index % 6) * 2,
                pulse: (age < 12 ? 92 : 68) + (index % 8) * 2,
                temperature: round(36.3 + (index % 5) * 0.1),
                saturation: 96 + (index % 4),
                height: age < 12 ? 85 + age * 4 : 150 + (index % 20),
                weight: age < 12 ? 12 + age * 2 : 48 + (index % 24),
              }
            : {};
  const texts =
    code === "DEMO-URINALYSIS"
      ? {
          p0: "DEMO - kuning muda",
          p1: "DEMO - jernih",
          p4: "Negatif (simulasi DEMO)",
          p5: "Negatif (simulasi DEMO)",
          p6: "Negatif (simulasi DEMO)",
          p7: "Negatif (simulasi DEMO)",
          p8: "Negatif (simulasi DEMO)",
          p9: "Negatif (simulasi DEMO)",
          p10: "DEMO - contoh isian sedimen untuk latihan aplikasi; belum diverifikasi.",
        }
      : code === "DEMO-XRAY-01"
        ? {
            modalitas: "DEMO - radiografi thorax simulasi",
            organ: "DEMO - thorax",
            sisi: "DEMO - bilateral",
            indikasi: "DEMO - latihan pencatatan pemeriksaan radiologi",
            teknik: "DEMO - proyeksi PA simulasi",
            kontras: "DEMO - tanpa kontras",
            temuan: `DEMO - narasi radiologi sintetis untuk ${patient.name}. Tidak berasal dari citra pasien.`,
            pengukuran:
              "DEMO - contoh pengukuran untuk uji tampilan; belum dinilai.",
            kesimpulan:
              "DEMO - kesimpulan simulasi untuk latihan, memerlukan penilaian pengguna.",
            dokter_pembaca: "DEMO - petugas penilai belum memverifikasi",
            referensi_citra: "DEMO - tidak ada citra nyata yang diunggah",
          }
        : {};
  return result.snapshot.parameters.map((parameter) => {
    if (parameter.type === "number") {
      assert.ok(
        Number.isFinite(numbers[parameter.key]),
        `Nilai angka DEMO tidak tersedia: ${code}/${parameter.key}`,
      );
      return {
        key: parameter.key,
        state: "available",
        comparator: "=",
        number: numbers[parameter.key],
        abnormal: false,
      };
    }
    assert.ok(
      ["text", "narrative", "qualitative"].includes(parameter.type),
      "Tipe parameter DEMO berubah; periksa master sebelum melanjutkan",
    );
    const text = texts[parameter.key];
    assert.ok(text, `Teks DEMO tidak tersedia: ${code}/${parameter.key}`);
    if (parameter.type === "qualitative" && parameter.choices?.length)
      assert.ok(parameter.choices.includes(text));
    return { key: parameter.key, state: "available", text, abnormal: false };
  });
}

let headers;
async function call(path, body, method = body === undefined ? "GET" : "POST") {
  const response = await fetch(origin + "/api" + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(
      `${method} ${path}: ${response.status} ${error.message ?? "Permintaan gagal"}`,
    );
  }
  return response.json();
}

try {
  const login = await fetch(origin + "/api/auth/login", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "DEMO.admin",
      password: process.env.DEMO_PASSWORD,
    }),
  });
  assert.equal(login.status, 201, "Login akun lokal gagal");
  const session = await login.json();
  headers = {
    Origin: origin,
    Cookie: login.headers.get("set-cookie").split(";")[0],
    "X-CSRF-Token": session.csrf,
    "Content-Type": "application/json",
  };
  const organizationId = session.user.organizationId;
  const where = { organizationId };
  const patients = await db.patient.findMany({
    where: { ...where, demo: true, identity: { startsWith: patientBatch } },
    orderBy: { identity: "asc" },
  });
  assert.equal(patients.length, 50, "Batch harus berisi tepat 50 pasien dummy");
  assert.ok(patients.every((patient) => patient.name.startsWith("DEMO50 ")));
  const patientIds = patients.map((patient) => patient.id);
  const existing = await db.examinationRecord.findMany({
    where: { ...where, patientId: { in: patientIds }, referenceContext: batch },
  });
  assert.equal(
    new Set(existing.map((record) => record.patientId)).size,
    existing.length,
    "Batch pemeriksaan ganda ditemukan",
  );
  const [catalog, users] = await Promise.all([
    call("/catalog"),
    call("/users"),
  ]);
  const activeUsers = users.filter(
    (user) =>
      user.active &&
      user.organizationId === organizationId &&
      user.role === "admin",
  );
  const inputUser =
    activeUsers.find((user) => user.username === "admin 2") ??
    activeUsers.find((user) => user.id === session.user.id);
  const reviewer =
    activeUsers.find((user) => user.username === "admin 1") ??
    activeUsers.find((user) => user.username === "DEMO.doctor") ??
    inputUser;
  assert.ok(inputUser && reviewer);
  const definitions = new Map(
    catalog.tests
      .filter((test) => test.active && test.category.active)
      .map((test) => [test.code, test]),
  );
  for (const code of new Set(packages.flat()))
    assert.ok(definitions.has(code), `Tes master tidak tersedia: ${code}`);
  const patientsBefore = digest(
    await db.patient.findMany({ where, orderBy: { id: "asc" } }),
  );
  const otherWhere = {
    ...where,
    OR: [{ referenceContext: null }, { referenceContext: { not: batch } }],
  };
  const otherRecordsBefore = digest(
    await db.examinationRecord.findMany({
      where: otherWhere,
      orderBy: { id: "asc" },
      include: {
        results: { orderBy: { id: "asc" } },
        specimens: { orderBy: { id: "asc" } },
        interpretations: { orderBy: { id: "asc" } },
        reports: { orderBy: { id: "asc" } },
      },
    }),
  );
  const plan = {
    batch,
    database: databaseUrl.pathname.slice(1),
    patients: patients.length,
    existingExaminations: existing.length,
    wouldCreate: patients.length - existing.length,
    plannedTestResults:
      packages.reduce((total, tests) => total + tests.length, 0) * 10,
    inputAccount: inputUser.username,
    reviewerAccount: reviewer.username,
    status: "draft",
    dryRun,
  };
  console.log(JSON.stringify(plan));
  if (!dryRun) {
    let created = 0,
      savedResults = 0,
      createdSpecimens = 0;
    for (let index = 0; index < patients.length; index++) {
      const patient = patients[index];
      const tests = packages[index % packages.length].map((code) =>
        definitions.get(code),
      );
      let recordId = existing.find(
        (record) => record.patientId === patient.id,
      )?.id;
      if (!recordId) {
        const examinedAt = new Date(
          Date.parse("2026-11-27T09:00:00+07:00") -
            (index % 27) * 86400000 +
            (index % 4) * 3600000,
        ).toISOString();
        const record = await call("/records", {
          patientId: patient.id,
          assignedToId: inputUser.id,
          reviewerId: reviewer.id,
          examinedAt,
          referral: {
            type: "self",
            reason:
              "DEMO50 - simulasi kunjungan pemeriksaan untuk latihan aplikasi",
          },
          clinicalInfo:
            "DEMO50 - seluruh angka, spesimen dan narasi merupakan data sintetis untuk latihan. Hasil belum diverifikasi.",
          referenceContext: batch,
          testIds: tests.map((test) => test.id),
        });
        recordId = record.id;
        created++;
      }
      let record = await call("/records/" + recordId);
      assert.equal(record.patientId, patient.id);
      assert.deepEqual(
        record.results.map((result) => result.testId).sort(),
        tests.map((test) => test.id).sort(),
      );
      // Resume partially completed imports without replacing results entered by users.
      if (record.status === "draft" && !record.finalizedAt) {
        for (const result of record.results) {
          if (result.values.some((value) => value.state === "available"))
            continue;
          await call(
            `/records/${recordId}/results/${result.id}`,
            {
              revision: record.revision,
              source: "internal",
              performerId: organizationId,
              values: valuesFor(result, index, patient),
            },
            "PATCH",
          );
          savedResults++;
          record = await call("/records/" + recordId);
        }
        const specimenGroups = new Map();
        for (const result of record.results) {
          const type = result.snapshot.allowedSpecimens[0];
          if (type)
            specimenGroups.set(type, [
              ...(specimenGroups.get(type) ?? []),
              result.id,
            ]);
        }
        for (const [type, resultIds] of specimenGroups) {
          const label = `${batch}-${String(index + 1).padStart(3, "0")}-${type}`;
          if (record.specimens.some((specimen) => specimen.label === label))
            continue;
          const time = Date.parse(record.examinedAt);
          await call(`/records/${recordId}/specimens`, {
            revision: record.revision,
            label,
            type,
            collectedAt: new Date(time - 1800000).toISOString(),
            receivedAt: new Date(time - 1200000).toISOString(),
            collector: "Petugas DEMO50 (simulasi)",
            condition: "DEMO - spesimen simulasi untuk latihan aplikasi",
            rejected: false,
            resultIds,
          });
          createdSpecimens++;
          record = await call("/records/" + recordId);
        }
      }
      if ((index + 1) % 10 === 0)
        console.log(`DEMO50: ${index + 1}/50 pasien selesai`);
    }
    const records = await db.examinationRecord.findMany({
      where: { ...where, referenceContext: batch },
      include: {
        results: { include: { specimenLinks: true } },
        specimens: true,
      },
      orderBy: { number: "asc" },
    });
    assert.equal(records.length, 50);
    assert.equal(new Set(records.map((record) => record.patientId)).size, 50);
    for (const record of records)
      for (const result of record.results) {
        assert.ok(
          result.values.length > 0 &&
            result.values.every((value) => value.state === "available"),
          "Hasil dummy belum lengkap",
        );
        if (result.snapshot.allowedSpecimens.length)
          assert.ok(
            result.specimenLinks.length > 0,
            "Spesimen belum terhubung",
          );
      }
    assert.equal(
      digest(await db.patient.findMany({ where, orderBy: { id: "asc" } })),
      patientsBefore,
      "Data pasien berubah selama pengisian",
    );
    assert.equal(
      digest(
        await db.examinationRecord.findMany({
          where: otherWhere,
          orderBy: { id: "asc" },
          include: {
            results: { orderBy: { id: "asc" } },
            specimens: { orderBy: { id: "asc" } },
            interpretations: { orderBy: { id: "asc" } },
            reports: { orderBy: { id: "asc" } },
          },
        }),
      ),
      otherRecordsBefore,
      "Pemeriksaan di luar batch berubah",
    );
    if (created || savedResults || createdSpecimens)
      await db.auditEvent.create({
        data: {
          userId: session.user.id,
          organizationId,
          action: "DEMO_EXAMINATIONS_SEEDED",
          details: { batch, created, savedResults, createdSpecimens },
        },
      });
    const summary = await call("/summary");
    const result = {
      batch,
      created,
      savedResults,
      createdSpecimens,
      batchPatients: 50,
      batchExaminations: records.length,
      batchTestResults: records.reduce(
        (count, record) => count + record.results.length,
        0,
      ),
      batchSpecimens: records.reduce(
        (count, record) => count + record.specimens.length,
        0,
      ),
      completedParameters: records
        .flatMap((record) => record.results)
        .reduce((count, result) => count + result.values.length, 0),
      dateFrom: records
        .map((record) => record.examinedAt.toISOString())
        .sort()[0],
      dateTo: records
        .map((record) => record.examinedAt.toISOString())
        .sort()
        .at(-1),
      statusCounts: records.reduce(
        (counts, record) => ({
          ...counts,
          [record.status]: (counts[record.status] ?? 0) + 1,
        }),
        {},
      ),
      summary,
      existingPatientsUnchanged: true,
      otherRecordsUnchanged: true,
      records: records.map((record) => ({
        id: record.id,
        number: record.number,
        patientId: record.patientId,
        tests: record.results.map((test) => test.snapshot.code),
      })),
    };
    await mkdir("private/ops", { recursive: true });
    await writeFile(
      "private/ops/demo-examinations-20261127.json",
      JSON.stringify(result, null, 2),
    );
    console.log(JSON.stringify({ ...result, records: undefined }, null, 2));
  }
} finally {
  if (headers) await call("/auth/logout", {}).catch(() => {});
  await db.$disconnect();
}
