import "reflect-metadata";
import "dotenv/config";
import * as argon2 from "argon2";
import { Database } from "../apps/api/src/common/database";
import { RecordsService } from "../apps/api/src/modules/records";
import { PatientsService } from "../apps/api/src/modules/patients";
import { roles } from "../apps/api/src/common/security";
const db = new Database();
const method = "DEMO - metode belum tervalidasi";
const number = (key: string, name = key, unit = "") => ({
  key,
  name,
  type: "number",
  unit,
  method,
  reference: { kind: "na" },
});
const narrative = (key: string, name = key) => ({
  key,
  name,
  type: "narrative",
  unit: "",
  method,
  reference: { kind: "na" },
});
const qualitative = (key: string, name = key) => ({
  key,
  name,
  type: "qualitative",
  unit: "",
  method,
  reference: { kind: "na" },
  choices: ["Negatif", "Positif", "Tidak konklusif"],
});
const serial = (key: string, name = key) => ({
  key,
  name,
  type: "serial",
  unit: "",
  method,
  reference: { kind: "na" },
});
const groups: [string, string, string, string[], string[]][] = [
  [
    "HEM",
    "Hematologi",
    "laboratory",
    ["darah_utuh"],
    ["Hitung jenis leukosit", "Retikulosit", "Apusan darah tepi", "LED"],
  ],
  [
    "HEMOST",
    "Hemostasis",
    "laboratory",
    ["plasma"],
    ["PT", "INR", "aPTT", "Fibrinogen", "D-dimer", "Faktor pembekuan"],
  ],
  [
    "GLU",
    "Glukosa dan metabolisme",
    "laboratory",
    ["serum", "plasma"],
    [
      "Glukosa puasa",
      "Glukosa sewaktu",
      "Glukosa dua jam setelah makan",
      "HbA1c",
      "Laktat",
    ],
  ],
  [
    "LIPID",
    "Profil lipid",
    "laboratory",
    ["serum"],
    [
      "Kolesterol total",
      "LDL",
      "HDL",
      "Trigliserida",
      "ApoB",
      "Lipoprotein(a)",
    ],
  ],
  [
    "LIVER",
    "Panel hati",
    "laboratory",
    ["serum"],
    [
      "AST/SGOT",
      "ALT/SGPT",
      "Bilirubin total",
      "Bilirubin direk",
      "ALP",
      "GGT",
      "Albumin",
      "Protein total",
    ],
  ],
  [
    "RENAL",
    "Panel ginjal",
    "laboratory",
    ["serum"],
    ["Ureum", "Kreatinin", "Cystatin C", "eGFR dari sumber hasil"],
  ],
  [
    "ELEC",
    "Elektrolit dan gas darah",
    "laboratory",
    ["plasma"],
    [
      "Natrium",
      "Kalium",
      "Klorida",
      "Kalsium",
      "Magnesium",
      "Fosfat",
      "pH darah",
      "pCO2",
      "pO2",
      "Bikarbonat",
    ],
  ],
  [
    "CARD",
    "Penanda jantung",
    "laboratory",
    ["serum"],
    ["Troponin", "CK-MB", "BNP", "NT-proBNP"],
  ],
  [
    "HORM",
    "Hormon",
    "laboratory",
    ["serum"],
    [
      "TSH",
      "FT4",
      "FT3",
      "Insulin",
      "Kortisol",
      "Prolaktin",
      "FSH",
      "LH",
      "Estradiol",
      "Progesteron",
      "Testosteron",
      "Beta-hCG",
    ],
  ],
  [
    "IMM",
    "Imunologi dan autoimun",
    "laboratory",
    ["serum"],
    [
      "Imunoglobulin",
      "C3",
      "C4",
      "ANA",
      "Anti-dsDNA",
      "Rheumatoid factor",
      "Anti-CCP",
    ],
  ],
  [
    "INFL",
    "Penanda inflamasi",
    "laboratory",
    ["serum"],
    ["CRP", "hs-CRP", "Prokalsitonin"],
  ],
  [
    "SERO",
    "Serologi dan antigen infeksi",
    "laboratory",
    ["serum"],
    [
      "HBsAg",
      "Anti-HBs",
      "Anti-HCV",
      "HIV - metode belum ditetapkan",
      "Sifilis",
      "Dengue NS1",
      "Dengue antibodi",
    ],
  ],
  [
    "MICRO",
    "Mikrobiologi",
    "laboratory",
    ["swab", "sputum", "pus", "urine"],
    [
      "Pewarnaan Gram",
      "Kultur bakteri",
      "Kultur jamur",
      "Identifikasi organisme",
    ],
  ],
  [
    "PARA",
    "Parasitologi",
    "laboratory",
    ["feses"],
    ["Telur cacing", "Protozoa", "Templat parasit lainnya"],
  ],
  [
    "MOL",
    "Molekuler dan genetik",
    "laboratory",
    ["swab"],
    ["PCR/NAAT", "Viral load", "HPV DNA", "Varian genetik"],
  ],
  ["URINE", "Urinalisis", "laboratory", ["urine"], []],
  [
    "FEC",
    "Feses",
    "laboratory",
    ["feses"],
    ["Darah samar/FIT", "Calprotectin", "Antigen feses"],
  ],
  [
    "FLUID",
    "Cairan tubuh",
    "laboratory",
    ["pleura", "asites", "sendi", "cairan_serebrospinal"],
    [],
  ],
  ["ANDRO", "Andrologi", "laboratory", ["semen"], []],
  [
    "PATH",
    "Patologi anatomi dan sitologi",
    "laboratory",
    ["jaringan", "sel"],
    ["Histopatologi", "Sitologi", "Pap smear", "Imunohistokimia"],
  ],
  [
    "BLOOD",
    "Imunohematologi",
    "laboratory",
    ["darah_utuh"],
    [
      "ABO",
      "Rhesus",
      "Direct antiglobulin test",
      "Indirect antiglobulin test",
      "Skrining antibodi",
      "Uji silang serasi",
    ],
  ],
  [
    "TOX",
    "Toksikologi dan kadar obat",
    "laboratory",
    ["urine"],
    ["Skrining zat", "Konfirmasi zat", "Kadar obat terapeutik", "Logam berat"],
  ],
  [
    "VIT",
    "Vitamin dan nutrisi",
    "laboratory",
    ["serum"],
    [
      "Vitamin D",
      "Vitamin B12",
      "Folat",
      "Ferritin",
      "Besi",
      "Transferrin/TIBC",
      "Zinc",
    ],
  ],
  [
    "XRAY",
    "Rontgen",
    "radiology",
    [],
    ["Thorax", "Abdomen", "Tulang", "Sendi", "Tulang belakang"],
  ],
  ["US", "USG dan Doppler", "radiology", [], ["USG", "Doppler"]],
  ["CT", "CT scan", "radiology", [], ["CT scan"]],
  ["MRI", "MRI", "radiology", [], ["MRI"]],
  ["MAM", "Mamografi", "radiology", [], ["Mamografi"]],
  ["DXA", "Densitometri tulang", "radiology", [], ["DXA"]],
  [
    "DENT",
    "Radiologi gigi",
    "radiology",
    [],
    ["Panoramik", "Periapikal", "Sefalometri", "CBCT"],
  ],
  [
    "NUC",
    "Kedokteran nuklir",
    "radiology",
    [],
    ["Scintigrafi", "SPECT", "PET/CT"],
  ],
  [
    "HEART",
    "Jantung",
    "other",
    [],
    ["EKG", "Holter", "Treadmill", "Ekokardiografi"],
  ],
  ["LUNG", "Paru", "other", [], ["Spirometri", "Fungsi paru"]],
  ["EAR", "Pendengaran", "other", [], ["Audiometri", "Timpanometri"]],
  [
    "EYE",
    "Mata",
    "other",
    [],
    ["Visus", "Tonometri", "Funduskopi", "OCT", "Lapang pandang"],
  ],
  ["NEURO", "Neurofisiologi", "other", [], ["EEG", "EMG", "Hantaran saraf"]],
  [
    "ENDO",
    "Endoskopi",
    "other",
    [],
    ["Gastroskopi", "Kolonoskopi", "Bronkoskopi"],
  ],
  ["SLEEP", "Tidur", "other", [], ["Polisomnografi"]],
  ["BASIC", "Pengukuran dasar", "other", [], []],
];
async function seed() {
  if (
    process.env.NODE_ENV === "production" ||
    process.env.DEMO_SEED !== "true" ||
    !process.env.DEMO_PASSWORD ||
    process.env.DEMO_PASSWORD.length < 12
  )
    throw Error(
      "Seed hanya DEMO lokal; set DEMO_SEED=true dan DEMO_PASSWORD minimal 12 karakter",
    );
  const org = await db.organization.upsert({
    where: { id: "11111111-1111-4111-8111-111111111111" },
    create: {
      id: "11111111-1111-4111-8111-111111111111",
      name: "LABORATORIUM MANDIRI - DEMO",
      kind: "recorder",
      demo: true,
    },
    update: {},
  });
  const partner = await db.organization.upsert({
    where: { id: "22222222-2222-4222-8222-222222222222" },
    create: {
      id: "22222222-2222-4222-8222-222222222222",
      name: "Fasilitas Mitra Sintetis - DEMO",
      kind: "partner",
      demo: true,
    },
    update: {},
  });
  await db.practitioner.upsert({
    where: { id: "33333333-3333-4333-8333-333333333333" },
    create: {
      id: "33333333-3333-4333-8333-333333333333",
      name: "Dokter Pengirim Sintetis - DEMO",
      profession: "Dokter",
      organizationId: partner.id,
    },
    update: {},
  });
  const templates = {
    radiology: [
      "modalitas",
      "organ",
      "sisi",
      "indikasi",
      "teknik",
      "kontras",
      "temuan",
      "pengukuran",
      "kesimpulan",
      "dokter_pembaca",
      "referensi_citra",
    ].map((k) => narrative(k, k.replaceAll("_", " "))),
    other: [
      narrative("teknik", "Teknik pemeriksaan"),
      narrative("pengukuran", "Pengukuran"),
      narrative("temuan", "Temuan"),
      narrative("kesimpulan", "Kesimpulan"),
    ],
    pathology: [
      narrative("makroskopis", "Makroskopis"),
      narrative("mikroskopis", "Mikroskopis"),
      narrative("kesimpulan", "Kesimpulan"),
    ],
  };
  const templateIds: Record<string, string> = {};
  for (const [key, fields] of Object.entries(templates)) {
    const t = await db.resultTemplate.upsert({
      where: { code: "DEMO-TPL-" + key },
      create: {
        code: "DEMO-TPL-" + key,
        name: "Templat " + key + " - DEMO",
        fields,
      },
      update: {},
    });
    templateIds[key] = t.id;
  }
  const categoryIds: Record<string, string> = {};
  const testsByCategory: Record<string, string[]> = {};
  const add = async (
    code: string,
    name: string,
    category: string,
    allowedSpecimens: string[],
    parameters: any[],
    templateId?: string,
  ) => {
    const t = await db.testDefinition.upsert({
      where: { code },
      create: {
        code,
        name: name + " - DEMO",
        categoryId: categoryIds[category],
        allowedSpecimens,
        parameters,
        templateId,
        method,
      },
      update: {},
    });
    await db.catalogVersion.upsert({
      where: { testId_version: { testId: t.id, version: t.version } },
      create: {
        testId: t.id,
        version: t.version,
        snapshot: JSON.parse(JSON.stringify(t)),
      },
      update: {},
    });
    (testsByCategory[category] ??= []).push(t.id);
    return t;
  };
  for (const [code, name, group, specimens, tests] of groups) {
    const c = await db.category.upsert({
      where: { code },
      create: { code, name: name + " - DEMO", group },
      update: {},
    });
    categoryIds[code] = c.id;
    for (const [i, test] of tests.entries()) {
      let params: any[] = [number("value", test)];
      let tpl: string | undefined;
      if (group === "radiology") {
        params = templates.radiology;
        tpl = templateIds.radiology;
      } else if (group === "other") {
        params = templates.other;
        tpl = templateIds.other;
      } else if (code === "PATH") {
        params = templates.pathology;
        tpl = templateIds.pathology;
      } else if (["SERO", "BLOOD", "PARA", "MICRO"].includes(code))
        params = [narrative("hasil", test)];
      await add(
        "DEMO-" + code + "-" + String(i + 1).padStart(2, "0"),
        test,
        code,
        specimens,
        params,
        tpl,
      );
    }
  }
  await add(
    "DEMO-CBC",
    "Darah lengkap",
    "HEM",
    ["darah_utuh"],
    [
      ["hb", "Hb", "g/dL"],
      ["hct", "Hematokrit", "%"],
      ["rbc", "Eritrosit", "10^6/uL"],
      ["wbc", "Leukosit", "10^3/uL"],
      ["plt", "Trombosit", "10^3/uL"],
      ["mcv", "MCV", "fL"],
      ["mch", "MCH", "pg"],
      ["mchc", "MCHC", "g/dL"],
      ["rdw", "RDW", "%"],
    ].map(([k, n, u]) => number(k, n, u)),
  );
  await add(
    "DEMO-URINALYSIS",
    "Urinalisis lengkap",
    "URINE",
    ["urine"],
    [
      "Warna",
      "Kejernihan",
      "Berat jenis",
      "pH",
      "Protein",
      "Glukosa",
      "Keton",
      "Darah",
      "Nitrit",
      "Leukosit",
      "Sedimen",
    ].map((n, i) =>
      [2, 3].includes(i) ? number("p" + i, n) : narrative("p" + i, n),
    ),
  );
  await add(
    "DEMO-OGTT",
    "Tes toleransi glukosa berdasarkan waktu",
    "GLU",
    ["plasma"],
    [serial("glucose", "Glukosa serial")],
  );
  await add(
    "DEMO-UACR",
    "Rasio albumin/kreatinin urine",
    "RENAL",
    ["urine"],
    [number("uacr", "Rasio albumin/kreatinin")],
  );
  await add(
    "DEMO-UALB",
    "Albumin urine",
    "RENAL",
    ["urine"],
    [number("albumin", "Albumin urine")],
  );
  await add(
    "DEMO-MALARIA",
    "Malaria",
    "PARA",
    ["darah_utuh"],
    [qualitative("malaria", "Malaria")],
  );
  await add(
    "DEMO-AST",
    "Kepekaan antimikroba",
    "MICRO",
    ["swab", "sputum", "urine", "pus"],
    [
      {
        key: "organisms",
        name: "Organisme dan kepekaan",
        type: "microbiology",
        unit: "",
        method,
        reference: { kind: "na" },
      },
    ],
  );
  await add(
    "DEMO-STOOL",
    "Feses makroskopis dan mikroskopis",
    "FEC",
    ["feses"],
    [narrative("makroskopis"), narrative("mikroskopis")],
  );
  for (const type of ["pleura", "asites", "sendi", "cairan_serebrospinal"])
    await add(
      "DEMO-FLUID-" + type,
      "Analisis cairan " + type,
      "FLUID",
      [type],
      ["Hitung sel", "Diferensial", "Protein", "Glukosa", "LDH", "Kristal"].map(
        (n, i) => (i === 5 ? narrative("p" + i, n) : number("p" + i, n)),
      ),
    );
  await add(
    "DEMO-SEMEN",
    "Analisis semen",
    "ANDRO",
    ["semen"],
    [
      "Volume",
      "Konsentrasi",
      "Jumlah",
      "Motilitas",
      "Morfologi",
      "Vitalitas",
    ].map((n, i) => number("p" + i, n)),
  );
  await add(
    "DEMO-VITAL",
    "Pengukuran dasar",
    "BASIC",
    [],
    [
      ["systolic", "Tekanan sistolik", "mmHg"],
      ["diastolic", "Tekanan diastolik", "mmHg"],
      ["pulse", "Nadi", "/menit"],
      ["temperature", "Suhu", "C"],
      ["saturation", "Saturasi", "%"],
      ["height", "Tinggi", "cm"],
      ["weight", "Berat", "kg"],
    ].map(([k, n, u]) => number(k, n, u)),
  );
  for (const c of ["HEM", "LIPID", "LIVER", "RENAL", "ELEC"])
    await db.panelDefinition.upsert({
      where: { code: "DEMO-PANEL-" + c },
      create: {
        code: "DEMO-PANEL-" + c,
        name: groups.find((g) => g[0] === c)![1] + " - DEMO",
        tests: { create: testsByCategory[c].map((testId) => ({ testId })) },
      },
      update: {},
    });
  const passwordHash = await argon2.hash(process.env.DEMO_PASSWORD, {
    type: argon2.argon2id,
  });
  const users: Record<string, any> = {};
  for (const role of roles)
    users[role] = await db.user.upsert({
      where: { username: "DEMO." + role },
      create: {
        username: "DEMO." + role,
        name: "Administrator - DEMO",
        role,
        organizationId: org.id,
        categories: [],
        passwordHash,
      },
      update: { passwordHash },
    });
  const patients = [];
  for (let i = 1; i <= 8; i++) {
    let p = await db.patient.findFirst({
      where: { identity: "DEMO-" + i, organizationId: org.id },
    });
    if (!p)
      p = await db.patient.create({
        data: {
          name: "Pasien Sintetis " + String(i).padStart(2, "0") + " - DEMO",
          identity: "DEMO-" + i,
          birthDate: new Date("1990-01-" + String(i).padStart(2, "0")),
          sex: i % 2 ? "female" : "male",
          organizationId: org.id,
          demo: true,
        },
      });
    patients.push(p);
  }
  if (
    !(await db.examinationRecord.count({ where: { organizationId: org.id } }))
  ) {
    const service = new RecordsService(db, new PatientsService(db));
    const cbc = await db.testDefinition.findUniqueOrThrow({
      where: { code: "DEMO-CBC" },
    });
    const urine = await db.testDefinition.findUniqueOrThrow({
      where: { code: "DEMO-URINALYSIS" },
    });
    const xray = await db.testDefinition.findUniqueOrThrow({
      where: { code: "DEMO-XRAY-01" },
    });
    for (let i = 0; i < 4; i++) {
      const r = await service.create(users.admin, {
        patientId: patients[i].id,
        examinedAt: new Date().toISOString(),
        assignedToId: users.admin.id,
        referral: {
          type: i % 2 ? "external" : "self",
          ...(i % 2
            ? { senderOrganizationId: partner.id, unit: "Poli Umum - DEMO" }
            : {}),
        },
        testIds: i === 0 ? [cbc.id, urine.id, xray.id] : [xray.id],
        panelIds: [],
      });
      if (i === 1)
        await service.transition(users.admin, r.id, "submit", {
          revision: 0,
        });
    }
  }
  console.log(
    "Seed DEMO selesai. Akun: DEMO.admin (Administrator). Kata sandi berasal dari DEMO_PASSWORD di .env lokal.",
  );
}
seed()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
