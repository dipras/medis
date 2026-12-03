import "dotenv/config";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

// Fixed batch identifiers make a repeated run safe without changing existing patients.
const batch = "DEMO50-20261127";
const dryRun = process.argv.includes("--dry-run");
assert.ok(
  process.argv.slice(2).every((arg) => arg === "--dry-run"),
  "Argumen tidak dikenal",
);
assert.notEqual(
  process.env.NODE_ENV,
  "production",
  "Data dummy hanya untuk aplikasi lokal",
);
const databaseUrl = new URL(process.env.DATABASE_URL);
assert.ok(
  ["localhost", "127.0.0.1", "[::1]"].includes(databaseUrl.hostname),
  "Database harus lokal",
);
const names = [
  ["Aditya Pratama", "male"],
  ["Aisyah Putri", "female"],
  ["Bagas Saputra", "male"],
  ["Bella Anggraini", "female"],
  ["Cahyo Nugroho", "male"],
  ["Citra Lestari", "female"],
  ["Dimas Ramadhan", "male"],
  ["Dewi Puspita", "female"],
  ["Eko Setiawan", "male"],
  ["Eka Wulandari", "female"],
  ["Fajar Hidayat", "male"],
  ["Farah Nabila", "female"],
  ["Galih Permana", "male"],
  ["Gita Maharani", "female"],
  ["Hendra Wijaya", "male"],
  ["Hana Safitri", "female"],
  ["Ilham Maulana", "male"],
  ["Intan Permatasari", "female"],
  ["Joko Santoso", "male"],
  ["Jihan Amalia", "female"],
  ["Kevin Kurniawan", "male"],
  ["Kartika Sari", "female"],
  ["Lukman Hakim", "male"],
  ["Laila Rahmawati", "female"],
  ["Miko Firmansyah", "male"],
  ["Maya Aprilia", "female"],
  ["Naufal Rizky", "male"],
  ["Nadia Zahra", "female"],
  ["Oki Darmawan", "male"],
  ["Olivia Kirana", "female"],
  ["Putra Wicaksono", "male"],
  ["Putri Ayuningtyas", "female"],
  ["Raka Mahendra", "male"],
  ["Ratna Kusuma", "female"],
  ["Surya Adinata", "male"],
  ["Sinta Melati", "female"],
  ["Taufik Akbar", "male"],
  ["Tiara Anjani", "female"],
  ["Umar Fadillah", "male"],
  ["Utami Rahayu", "female"],
  ["Vino Prakoso", "male"],
  ["Vina Oktaviani", "female"],
  ["Wahyu Pamungkas", "male"],
  ["Wulan Handayani", "female"],
  ["Yuda Purnama", "male"],
  ["Yasmin Aulia", "female"],
  ["Zaki Ardiansyah", "male"],
  ["Zahra Humaira", "female"],
  ["Arif Budiman", "male"],
  ["Anisa Fitri", "female"],
];
const birthYears = [
  1952, 1960, 1967, 1974, 1980, 1987, 1993, 1998, 2003, 2008, 2012, 2016, 2020,
  2023,
];
const patients = names.map(([name, sex], index) => {
  const number = String(index + 1).padStart(3, "0");
  const year = birthYears[index % birthYears.length];
  const month = String((index % 12) + 1).padStart(2, "0");
  const day = String(((index * 3) % 28) + 1).padStart(2, "0");
  return {
    name: `DEMO50 ${number} - ${name}`,
    identity: `${batch}-${number}`,
    birthDate: new Date(`${year}-${month}-${day}T00:00:00.000Z`),
    sex,
    address: `Alamat simulasi ${number}, Kota DEMO. Data fiktif untuk latihan aplikasi.`,
    ...(year >= 2012 ? { guardian: `Wali DEMO ${number}` } : {}),
    demo: true,
  };
});
assert.equal(patients.length, 50);
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl.toString() }),
});
const digest = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
try {
  const result = await db.$transaction(
    async (tx) => {
      const actor = await tx.user.findFirstOrThrow({
        where: { username: "DEMO.admin", active: true, role: "admin" },
        select: { id: true, organizationId: true },
      });
      const organizationId = actor.organizationId;
      const where = { organizationId };
      const identities = patients.map((patient) => patient.identity);
      const existingBatch = await tx.patient.findMany({
        where: { ...where, identity: { in: identities } },
      });
      assert.equal(
        new Set(existingBatch.map((patient) => patient.identity)).size,
        existingBatch.length,
        "Identitas batch ganda ditemukan; tidak ada data diubah",
      );
      for (const existing of existingBatch) {
        const expected = patients.find(
          (patient) => patient.identity === existing.identity,
        );
        assert.ok(
          existing.demo &&
            existing.name === expected.name &&
            existing.sex === expected.sex &&
            existing.birthDate.getTime() === expected.birthDate.getTime(),
          "Identitas batch dipakai data berbeda; data tersebut tidak diubah",
        );
      }
      const missing = patients.filter(
        (patient) =>
          !existingBatch.some(
            (existing) => existing.identity === patient.identity,
          ),
      );
      const before = await tx.patient.findMany({
        where,
        orderBy: { id: "asc" },
      });
      const recordsBefore = await tx.examinationRecord.count({ where });
      if (dryRun)
        return {
          batch,
          database: databaseUrl.pathname.slice(1),
          dryRun: true,
          patientsBefore: before.length,
          alreadyPresent: existingBatch.length,
          wouldCreate: missing.length,
          patientsAfter: before.length,
          examinations: recordsBefore,
        };
      if (missing.length) {
        const created = await tx.patient.createMany({
          data: missing.map((patient) => ({ ...patient, organizationId })),
        });
        assert.equal(created.count, missing.length);
        await tx.auditEvent.create({
          data: {
            userId: actor.id,
            organizationId,
            action: "DEMO_PATIENTS_SEEDED",
            details: { batch, count: created.count },
          },
        });
      }
      const batchRows = await tx.patient.findMany({
        where: { ...where, identity: { in: identities } },
        orderBy: { identity: "asc" },
      });
      const preserved = await tx.patient.findMany({
        where: { ...where, id: { in: before.map((patient) => patient.id) } },
        orderBy: { id: "asc" },
      });
      assert.equal(
        digest(before),
        digest(preserved),
        "Data pasien sebelumnya berubah; transaksi dibatalkan",
      );
      assert.equal(batchRows.length, 50);
      assert.equal(batchRows.filter((patient) => patient.demo).length, 50);
      assert.equal(
        new Set(batchRows.map((patient) => patient.number)).size,
        50,
      );
      const after = await tx.patient.count({ where });
      assert.equal(after, before.length + missing.length);
      assert.equal(await tx.examinationRecord.count({ where }), recordsBefore);
      return {
        batch,
        database: databaseUrl.pathname.slice(1),
        dryRun: false,
        patientsBefore: before.length,
        created: missing.length,
        alreadyPresent: existingBatch.length,
        batchTotal: batchRows.length,
        patientsAfter: after,
        examinations: recordsBefore,
        existingPatientsUnchanged: true,
        search: "DEMO50",
        patientNumbers: batchRows.map((patient) => patient.number),
      };
    },
    { isolationLevel: "Serializable", timeout: 20000 },
  );
  if (!dryRun) {
    await mkdir("private/ops", { recursive: true });
    await writeFile(
      "private/ops/demo-patients-20261127.json",
      JSON.stringify(result, null, 2),
    );
  }
  console.log(JSON.stringify(result, null, 2));
} finally {
  await db.$disconnect();
}
