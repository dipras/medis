import { test, expect, Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdir, writeFile, readFile } from "node:fs/promises";
const tag = "DEMO-UI-" + Date.now();
async function login(
  page: Page,
  role: string,
  password = process.env.DEMO_PASSWORD!,
) {
  await page.goto("/");
  await page.getByLabel("Nama pengguna", { exact: true }).fill("DEMO." + role);
  await page.getByLabel("Kata sandi", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(
    page.getByRole("heading", {
      name: "Ringkasan",
      exact: true,
    }),
  ).toBeVisible();
}
async function logout(page: Page) {
  await page.getByRole("button", { name: "Keluar", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Masuk ke ruang kerja" }),
  ).toBeVisible();
}
async function nav(page: Page, label: string) {
  if (await page.getByRole("button", { name: "Buka menu" }).isVisible())
    await page.getByRole("button", { name: "Buka menu" }).click();
  await page
    .locator("nav")
    .getByRole("button", { name: label, exact: true })
    .click();
  if ((page.viewportSize()?.width ?? 1440) <= 700)
    await expect
      .poll(() =>
        page
          .locator(".sidebar")
          .evaluate((el) => el.getBoundingClientRect().right),
      )
      .toBeLessThanOrEqual(1);
}
test("Alur UI nyata: pasien → multi-tes → spesimen → hasil → final → revisi → PDF", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page, "registration");
  await nav(page, "Pasien");
  await page.getByRole("button", { name: "Pasien Baru" }).click();
  const pf = page.getByRole("dialog");
  await pf.getByLabel("Nama pasien", { exact: true }).fill(tag);
  await pf.getByLabel("Tanggal lahir").fill("1990-01-01");
  await pf.getByLabel("Jenis kelamin").selectOption("female");
  await pf.getByRole("button", { name: "Simpan Pasien" }).click();
  await expect(pf).not.toBeVisible();
  await page.getByLabel("Cari pasien").fill(tag);
  await expect(page.getByText(tag, { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Catat Pemeriksaan", exact: true })
    .click();
  const create = page.getByRole("dialog");
  await create.getByLabel("Cari pasien", { exact: true }).fill(tag);
  await expect(
    create
      .getByLabel("Pilih pasien")
      .locator("option")
      .filter({ hasText: tag }),
  ).toHaveCount(1);
  const opt = await create
    .getByLabel("Pilih pasien")
    .locator("option")
    .filter({ hasText: tag })
    .getAttribute("value");
  await create.getByLabel("Pilih pasien").selectOption(opt!);
  for (const name of ["Darah lengkap", "Urinalisis lengkap", "Thorax"]) {
    await create.getByPlaceholder("Cari tes…").fill(name);
    await create
      .locator(".test-picker label")
      .filter({ hasText: name + " - DEMO" })
      .getByRole("checkbox")
      .check();
  }
  await create
    .getByRole("button", { name: "Buat Catatan Pemeriksaan" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Detail Pemeriksaan" }),
  ).toBeVisible();
  await expect(page.locator(".sticky-identity")).toContainText(tag);
  await page
    .getByRole("button", { name: "Unggah Dokumen", exact: true })
    .click();
  const letter = page.getByRole("dialog");
  await letter.getByLabel("Tujuan dokumen").selectOption("referral");
  await letter.getByLabel("Berkas", { exact: true }).setInputFiles({
    name: "surat-rujukan-DEMO.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n% Surat rujukan sintetis DEMO"),
  });
  await letter
    .getByRole("button", { name: "Unggah Dokumen", exact: true })
    .click();
  await expect(letter).not.toBeVisible();
  await expect(
    page.getByText("surat-rujukan-DEMO.pdf", { exact: true }),
  ).toBeVisible();
  await logout(page);
  await login(page, "operator");
  await nav(page, "Pencatatan Pemeriksaan");
  await page.getByLabel("Cari pemeriksaan").fill(tag);
  await page.getByRole("button", { name: "Buka", exact: true }).click();
  await expect(page.locator(".sticky-identity")).toContainText(tag);
  const cbc = page.locator(".result-section").filter({
    has: page.getByRole("heading", {
      name: "Darah lengkap - DEMO",
      exact: true,
    }),
  });
  for (const name of [
    "Hb",
    "Hematokrit",
    "Eritrosit",
    "Leukosit",
    "Trombosit",
    "MCV",
    "MCH",
    "MCHC",
    "RDW",
  ]) {
    await cbc
      .getByLabel("Status " + name, { exact: true })
      .selectOption("available");
    await cbc.getByLabel("Nilai " + name, { exact: true }).fill("7");
  }
  await cbc.getByRole("button", { name: "Simpan Hasil" }).click();
  await expect(
    cbc.getByRole("button", { name: "Simpan Hasil" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Tambah Spesimen" }).click();
  const spec = page.getByRole("dialog");
  await spec.getByLabel("Nomor / label spesimen").fill(tag + "-blood");
  await spec.getByLabel("Jenis spesimen").selectOption("darah_utuh");
  await spec.getByLabel("Petugas pengambilan").fill("Petugas Sintetis DEMO");
  await spec.getByLabel("Waktu pengambilan").fill("2026-10-07T09:00");
  await spec.getByLabel("Kondisi sampel").fill("Kondisi sintetis DEMO");
  await spec.getByRole("checkbox", { name: "Darah lengkap - DEMO" }).check();
  await spec.getByRole("button", { name: "Simpan Spesimen" }).click();
  await expect(spec).not.toBeVisible();
  await expect(page.getByText(tag + "-blood", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Ubah spesimen", exact: true })
    .click();
  await spec.getByLabel("Waktu penerimaan (opsional)").fill("2026-10-07T09:30");
  await spec.getByLabel("Kondisi sampel").fill("Spesimen diterima DEMO");
  await spec.getByRole("button", { name: "Simpan Spesimen" }).click();
  await expect(spec).not.toBeVisible();
  await expect(
    page.getByText("Spesimen diterima DEMO", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Kirim untuk Verifikasi" }).click();
  await expect(
    page.getByText("Menunggu verifikasi", { exact: true }),
  ).toBeVisible();
  await logout(page);
  await login(page, "verifier");
  await nav(page, "Verifikasi");
  await page.getByLabel("Cari pemeriksaan").fill(tag);
  await page.getByRole("button", { name: "Buka", exact: true }).click();
  await page
    .getByRole("button", { name: "Setujui Tes", exact: true })
    .first()
    .click();
  await page.getByRole("dialog").getByRole("checkbox").check();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Simpan Tinjauan" })
    .click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await page.getByRole("button", { name: "Finalisasi", exact: true }).click();
  await page.getByRole("dialog").getByRole("checkbox").check();
  await page.getByRole("button", { name: "Sahkan Laporan" }).click();
  await expect(page.getByRole("button", { name: "Buat Revisi" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Simpan Hasil" })).toHaveCount(
    0,
  );
  await expect(page.getByLabel("Versi laporan")).toHaveValue("1");
  await expect(
    page.getByRole("button", { name: "Ubah spesimen", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Buat Revisi" }).click();
  await page
    .getByRole("dialog")
    .getByLabel("Alasan (wajib)")
    .fill("Koreksi hasil sintetis DEMO UI");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Simpan Perubahan Status" })
    .click();
  await expect(page.getByLabel("Versi laporan")).toHaveValue("");
  const amended = page.locator(".result-section").filter({
    has: page.getByRole("heading", {
      name: "Darah lengkap - DEMO",
      exact: true,
    }),
  });
  await amended.getByLabel("Nilai Hb", { exact: true }).fill("8");
  await amended.getByRole("button", { name: "Simpan Hasil" }).click();
  await expect(
    amended.getByRole("button", { name: "Simpan Hasil" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Kirim untuk Verifikasi" }).click();
  await page.getByRole("button", { name: "Finalisasi", exact: true }).click();
  await page.getByRole("dialog").getByRole("checkbox").check();
  await page.getByRole("button", { name: "Sahkan Laporan" }).click();
  await expect(page.getByLabel("Versi laporan")).toHaveValue("2");
  await page.route(
    "**/api/records/*/reports/1",
    async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 600));
      await route.continue();
    },
    { times: 1 },
  );
  await page.getByLabel("Versi laporan").selectOption("1");
  await expect(page.getByText("Memuat data…", { exact: true })).toBeVisible();
  await expect(page.locator(".result-section")).toHaveCount(0);
  await expect(
    page
      .locator(".result-section")
      .filter({
        has: page.getByRole("heading", {
          name: "Darah lengkap - DEMO",
          exact: true,
        }),
      })
      .locator(".readonly-value")
      .first(),
  ).toContainText("7");
  await page.route(
    "**/api/records/*/reports/2",
    (route) =>
      route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          message: "Gangguan DEMO untuk menguji tampilan error",
        }),
      }),
    { times: 1 },
  );
  await page.getByLabel("Versi laporan").selectOption("2");
  await expect(
    page.getByText("Gangguan DEMO untuk menguji tampilan error"),
  ).toBeVisible();
  await expect(page.locator(".result-section")).toHaveCount(0);
  await page.getByRole("button", { name: "Coba lagi", exact: true }).click();
  await expect(
    page
      .locator(".result-section")
      .filter({
        has: page.getByRole("heading", {
          name: "Darah lengkap - DEMO",
          exact: true,
        }),
      })
      .locator(".readonly-value")
      .first(),
  ).toContainText("8");
  const event = page.waitForEvent("download");
  await page.getByRole("button", { name: "PDF Versi 2" }).click();
  const pdf = await event;
  expect(pdf.suggestedFilename()).toMatch(/laporan-EX-/);
  await nav(page, "Pasien");
  await page.getByLabel("Cari pasien").fill(tag);
  await expect(page.getByText(tag, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Riwayat", exact: true }).click();
  await page
    .getByLabel("Jenis tes", { exact: true })
    .selectOption({ label: "Darah lengkap - DEMO" });
  await expect(page.locator(".timeline-entry")).toHaveCount(1);
  await page
    .getByLabel("Jenis tes", { exact: true })
    .selectOption({ label: "MRI - DEMO" });
  await expect(
    page.getByText("Belum ada riwayat pada filter ini."),
  ).toBeVisible();
  await page.getByLabel("Jenis tes", { exact: true }).selectOption("");
  await expect(page.locator(".timeline-entry")).toHaveCount(1);
  await logout(page);
  expect(errors).toEqual([]);
});
test("Barcode spesimen: pencarian dengan Enter, pemeriksaan identitas dan PDF label", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page, "registration");
  const me = await (await page.request.get("/api/auth/me")).json();
  const headers = { Origin: "http://localhost:5173", "X-CSRF-Token": me.csrf };
  const catalog = await (await page.request.get("/api/catalog")).json();
  const staff = await (await page.request.get("/api/staff")).json();
  const patientResponse = await page.request.post("/api/patients", {
    headers,
    data: { name: tag + " barcode", birthDate: "1990-01-01", sex: "female" },
  });
  expect(patientResponse.status()).toBe(201);
  const patient = (await patientResponse.json()).patient;
  const testDefinition = catalog.tests.find(
    (t: any) => t.name === "Darah lengkap - DEMO" && t.active,
  );
  const recordResponse = await page.request.post("/api/records", {
    headers,
    data: {
      patientId: patient.id,
      examinedAt: "2026-10-08T10:00:00+07:00",
      assignedToId: staff.find((s: any) => s.role === "admin").id,
      testIds: [testDefinition.id],
      referral: { type: "self" },
    },
  });
  expect(recordResponse.status()).toBe(201);
  const record = await recordResponse.json();
  await logout(page);
  await login(page, "operator");
  const operator = await (await page.request.get("/api/auth/me")).json();
  const live = await (
    await page.request.get("/api/records/" + record.id)
  ).json();
  const specimenResponse = await page.request.post(
    "/api/records/" + record.id + "/specimens",
    {
      headers: {
        Origin: "http://localhost:5173",
        "X-CSRF-Token": operator.csrf,
      },
      data: {
        revision: live.revision,
        label: tag + " label",
        type: "darah_utuh",
        collectedAt: "2026-10-08T09:00:00+07:00",
        collector: "DEMO petugas barcode",
        condition: "DEMO",
        resultIds: [live.results[0].id],
      },
    },
  );
  expect(specimenResponse.status()).toBe(201);
  const specimen = await specimenResponse.json();
  await nav(page, "Pencatatan Pemeriksaan");
  await page.getByLabel("Tampilkan", { exact: true }).selectOption("specimens");
  const barcode = page.getByLabel("Pindai atau masukkan barcode spesimen");
  await barcode.fill(specimen.barcode);
  await barcode.press("Enter");
  await expect(
    page.locator(".specimen-lookup .patient-identity"),
  ).toContainText(patient.name);
  await barcode.fill("SP-999999999999999");
  await expect(page.locator(".specimen-lookup .patient-identity")).toHaveCount(
    0,
  );
  await barcode.press("Enter");
  await expect(
    page.locator(".specimen-lookup").getByRole("alert"),
  ).toContainText("Spesimen tidak ditemukan");
  await barcode.fill(specimen.barcode);
  await barcode.press("Enter");
  await expect(page.locator(".specimen-lookup").getByRole("alert")).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Buka pemeriksaan spesimen" }).click();
  await expect(page.locator(".sticky-identity")).toContainText(patient.name);
  await page.getByRole("button", { name: "Cetak label", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Cetak label spesimen" });
  await expect(dialog.locator(".patient-identity")).toContainText(patient.name);
  await expect(dialog).toContainText(specimen.barcode);
  await dialog.getByLabel("Format cetak label").selectOption("thermal");
  await dialog.getByLabel("Jumlah salinan label").fill("2");
  await page.setViewportSize({ width: 375, height: 900 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const accessibility = await new AxeBuilder({ page }).analyze();
  expect(accessibility.violations).toEqual([]);
  const pendingDownload = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Unduh PDF label" }).click();
  const file = await pendingDownload;
  expect(file.suggestedFilename()).toBe("label-" + specimen.barcode + ".pdf");
  const bytes = await readFile((await file.path())!);
  expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
  await mkdir("artifacts", { recursive: true });
  await writeFile("artifacts/DEMO-specimen-label.pdf", bytes);
  await dialog.getByRole("button", { name: "Tutup", exact: true }).click();
  await logout(page);
  expect(errors).toEqual([]);
});
test("Master melalui UI: kategori, templat, tes dan panel", async ({
  page,
}) => {
  await login(page, "admin");
  await nav(page, "Master Data");
  await page
    .getByLabel("Tampilkan", { exact: true })
    .selectOption("categories");
  await page.getByRole("button", { name: "Tambah Kategori" }).click();
  let d = page.getByRole("dialog");
  await d.getByLabel("Nama", { exact: true }).fill(tag + " kategori");
  await d.getByLabel("Kode internal").fill(tag + "-CAT");
  await d.getByLabel("Kelompok pemeriksaan").selectOption("other");
  await d.getByRole("button", { name: "Simpan Kategori" }).click();
  await expect(d).not.toBeVisible();
  await page.getByLabel("Tampilkan", { exact: true }).selectOption("templates");
  await page.getByRole("button", { name: "Tambah Templat" }).click();
  d = page.getByRole("dialog");
  await d.getByLabel("Nama", { exact: true }).fill(tag + " templat");
  await d.getByLabel("Kode internal").fill(tag + "-TPL");
  await d.getByLabel("Nama parameter").fill("Hasil sintetis DEMO");
  await d.getByLabel("Bentuk hasil").selectOption("qualitative");
  await d
    .getByLabel("Pilihan kategori (satu per baris)")
    .fill("Negatif\nPositif");
  await d.getByRole("button", { name: "Tambah aturan rujukan" }).click();
  await d.getByLabel("Bentuk nilai rujukan").nth(1).selectOption("text");
  await d
    .getByLabel("Teks nilai rujukan", { exact: true })
    .fill("Rujukan sintetis DEMO UI");
  await d.getByLabel("Satuan usia").nth(1).selectOption("days");
  await d.getByLabel("Usia maksimum", { exact: true }).nth(1).fill("28");
  await d.getByRole("button", { name: "Simpan Templat" }).click();
  await expect(d).not.toBeVisible();
  await page.getByLabel("Tampilkan", { exact: true }).selectOption("tests");
  await page.getByRole("button", { name: "Tambah Tes", exact: true }).click();
  d = page.getByRole("dialog");
  await d.getByLabel("Nama", { exact: true }).fill(tag + " tes");
  await d.getByLabel("Kode internal").fill(tag + "-TEST");
  await d
    .getByLabel("Kategori", { exact: true })
    .selectOption({ label: tag + " kategori" });
  await d
    .getByLabel("Templat hasil (opsional)")
    .selectOption({ label: tag + " templat" });
  await d.getByRole("button", { name: "Simpan Tes" }).click();
  await expect(d).not.toBeVisible();
  await page.getByLabel("Tampilkan", { exact: true }).selectOption("panels");
  await page.getByRole("button", { name: "Tambah Panel" }).click();
  d = page.getByRole("dialog");
  await d.getByLabel("Nama", { exact: true }).fill(tag + " panel");
  await d.getByLabel("Kode internal").fill(tag + "-PANEL");
  await d.getByRole("checkbox", { name: tag + " tes", exact: true }).check();
  await d.getByRole("button", { name: "Simpan Panel" }).click();
  await expect(d).not.toBeVisible();
  await page.getByLabel("Cari master").fill(tag + " panel");
  await expect(page.getByText(tag + " panel", { exact: true })).toBeVisible();
  await page
    .getByRole("row")
    .filter({ hasText: tag + " panel" })
    .getByRole("button", { name: "Ubah" })
    .click();
  d = page.getByRole("dialog");
  await d.getByRole("checkbox", { name: tag + " tes", exact: true }).uncheck();
  await d.getByRole("checkbox", { name: "Thorax - DEMO", exact: true }).check();
  await d.getByRole("button", { name: "Simpan Panel" }).click();
  await expect(d).not.toBeVisible();
  await page
    .getByRole("row")
    .filter({ hasText: tag + " panel" })
    .getByRole("button", { name: "Ubah" })
    .click();
  d = page.getByRole("dialog");
  await expect(
    d.getByRole("checkbox", { name: "Thorax - DEMO", exact: true }),
  ).toBeChecked();
  await expect(
    d.getByRole("checkbox", { name: tag + " tes", exact: true }),
  ).not.toBeChecked();
  await d.getByRole("button", { name: "Batal", exact: true }).click();
  await page
    .getByLabel("Tampilkan", { exact: true })
    .selectOption("organizations");
  await page
    .getByRole("button", { name: "Tambah Fasilitas", exact: true })
    .click();
  d = page.getByRole("dialog");
  await d.getByLabel("Nama", { exact: true }).fill(tag + " fasilitas");
  await d.getByRole("button", { name: "Simpan Fasilitas" }).click();
  await expect(d).not.toBeVisible();
  await page.getByLabel("Cari master").fill(tag + " fasilitas");
  await page
    .getByRole("row")
    .filter({ hasText: tag + " fasilitas" })
    .getByRole("button", { name: "Ubah" })
    .click();
  d = page.getByRole("dialog");
  await d
    .getByLabel("Nama", { exact: true })
    .fill(tag + " fasilitas diperbarui");
  await d.getByRole("button", { name: "Simpan Fasilitas" }).click();
  await expect(d).not.toBeVisible();
  await page
    .getByLabel("Tampilkan", { exact: true })
    .selectOption("practitioners");
  await page
    .getByRole("button", { name: "Tambah Praktisi", exact: true })
    .click();
  d = page.getByRole("dialog");
  await d.getByLabel("Nama", { exact: true }).fill(tag + " praktisi");
  await d.getByLabel("Profesi", { exact: true }).fill("DEMO dokter");
  await d
    .getByLabel("Fasilitas", { exact: true })
    .selectOption({ label: tag + " fasilitas diperbarui" });
  await d.getByRole("button", { name: "Simpan Praktisi" }).click();
  await expect(d).not.toBeVisible();
  await page.getByLabel("Cari master").fill(tag + " praktisi");
  await page
    .getByRole("row")
    .filter({ hasText: tag + " praktisi" })
    .getByRole("button", { name: "Ubah" })
    .click();
  d = page.getByRole("dialog");
  await d
    .getByLabel("Profesi", { exact: true })
    .fill("DEMO profesi diperbarui");
  await d.getByRole("button", { name: "Simpan Praktisi" }).click();
  await expect(d).not.toBeVisible();
  await expect(
    page.getByText("DEMO profesi diperbarui", { exact: true }),
  ).toBeVisible();
  await logout(page);
});
test("Navigasi, tiga ukuran layar, keyboard, audit axe dan console", async ({
  page,
}) => {
  const errors: string[] = [];
  const failed: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (
      r.url().includes("/api/") &&
      r.status() >= 400 &&
      !r.url().endsWith("/api/auth/me")
    )
      failed.push(r.status() + " " + new URL(r.url()).pathname);
  });
  await login(page, "operator");
  await mkdir("artifacts", { recursive: true });
  const audits: any[] = [];
  for (const width of [1440, 768, 375]) {
    await page.setViewportSize({ width, height: 1000 });
    await nav(page, "Ringkasan");
    await expect(
      page.getByRole("heading", { name: "Pemeriksaan terbaru" }),
    ).toBeVisible();
    await page.screenshot({
      path: "artifacts/dashboard-" + width + ".png",
      fullPage: true,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBeTruthy();
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    audits.push({
      width,
      violations: results.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.map((n) => n.target),
      })),
    });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const label of [
    "Pasien",
    "Pencatatan Pemeriksaan",
    "Hasil Laboratorium",
    "Hasil Radiologi",
    "Hasil Penunjang Lain",
    "Dokumen dan Laporan",
    "Master Data",
    "Pengguna dan Pengaturan",
  ]) {
    await nav(page, label);
    await expect(page.locator("main h1")).toContainText(label);
    await expect(page.locator("main .error")).toHaveCount(0);
    const a = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    audits.push({
      page: label,
      violations: a.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.map((n) => n.target),
      })),
    });
  }
  await page
    .getByRole("button", { name: "Catat Pemeriksaan", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Batal", exact: true }).focus();
  await page.keyboard.press("Tab");
  expect(
    await page.evaluate(
      () => document.activeElement?.closest('[role="dialog"]') !== null,
    ),
  ).toBeTruthy();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await writeFile(
    "artifacts/accessibility.json",
    JSON.stringify(audits, null, 2),
  );
  expect(errors).toEqual([]);
  expect(failed).toEqual([]);
  expect(audits.flatMap((a) => a.violations)).toEqual([]);
});

test("Pratinjau gambar melalui unduhan privat API", async ({ page }) => {
  await login(page, "operator");
  await page
    .getByRole("button", { name: "Catat Pemeriksaan", exact: true })
    .click();
  const create = page.getByRole("dialog");
  const option = await create
    .getByLabel("Pilih pasien")
    .locator("option")
    .nth(1)
    .getAttribute("value");
  await create.getByLabel("Pilih pasien").selectOption(option!);
  await create.getByPlaceholder("Cari tes…").fill("Thorax");
  await create
    .locator(".test-picker label")
    .filter({ hasText: "Thorax - DEMO" })
    .getByRole("checkbox")
    .check();
  await create
    .getByRole("button", { name: "Buat Catatan Pemeriksaan" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Detail Pemeriksaan" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Unggah Dokumen", exact: true })
    .click();
  const d = page.getByRole("dialog");
  await d.getByLabel("Berkas", { exact: true }).setInputFiles({
    name: "pratinjau-DEMO.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jC1sAAAAASUVORK5CYII=",
      "base64",
    ),
  });
  await d.getByRole("button", { name: "Unggah Dokumen", exact: true }).click();
  await expect(d).not.toBeVisible();
  await page.getByRole("button", { name: "Pratinjau", exact: true }).click();
  const preview = page.getByRole("dialog");
  await expect(preview.getByRole("img")).toBeVisible();
  expect(
    await preview
      .getByRole("img")
      .evaluate((img: HTMLImageElement) => img.naturalWidth),
  ).toBe(1);
  await preview.getByRole("button", { name: "Tutup", exact: true }).click();
  await logout(page);
});

test("Seluruh menu dan fungsi klinis aktif untuk Administrator dengan dropdown filter", async ({
  page,
}) => {
  await login(page, "admin");
  for (const label of [
    "Ringkasan",
    "Pasien",
    "Pencatatan Pemeriksaan",
    "Hasil Laboratorium",
    "Hasil Radiologi",
    "Hasil Penunjang Lain",
    "Verifikasi",
    "Dokumen dan Laporan",
    "Master Data",
    "Pengguna dan Pengaturan",
  ]) {
    await expect(
      page.locator("nav").getByRole("button", { name: label, exact: true }),
    ).toBeEnabled();
    await nav(page, label);
    await expect(page.locator("main h1")).toContainText(label);
    if (
      [
        "Pasien",
        "Pencatatan Pemeriksaan",
        "Hasil Laboratorium",
        "Hasil Radiologi",
        "Hasil Penunjang Lain",
        "Verifikasi",
        "Dokumen dan Laporan",
      ].includes(label)
    )
      await expect(
        page.getByText("Modul " + label + " aktif.", { exact: false }),
      ).toHaveCount(0);
  }
  await page
    .getByLabel("Tampilkan", { exact: true })
    .selectOption("operations");
  await expect(
    page.getByRole("heading", { name: "Pencadangan & layanan lokal" }),
  ).toBeVisible();
  await page.getByLabel("Interval backup (jam)").fill("48");
  await page.getByRole("button", { name: "Simpan Jadwal" }).click();
  await expect(
    page.getByText("Jadwal tersimpan", { exact: true }),
  ).toBeVisible();
  await logout(page);
});
test("Seluruh kategori DEMO menjadi submodul aktif; katalog, master dan pencatatan terhubung", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page, "admin");
  const catalog = await (await page.request.get("/api/catalog")).json();
  const groups: Record<string, string> = {
    laboratory: "Hasil Laboratorium",
    radiology: "Hasil Radiologi",
    other: "Hasil Penunjang Lain",
  };
  const categories = catalog.categories.filter((c: any) =>
    c.name.endsWith(" - DEMO"),
  );
  expect(categories.length).toBeGreaterThanOrEqual(39);
  for (const [key, label] of Object.entries(groups)) {
    await nav(page, label);
    for (const c of categories.filter((c: any) => c.group === key)) {
      await page
        .getByLabel("Tampilkan", { exact: true })
        .selectOption("category-" + c.id);
      await expect(
        page.getByRole("heading", { name: c.name, exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Kelola tes kategori" }),
      ).toBeVisible();
      await expect(
        page.getByText("Akses hasil kategori ini memerlukan peran klinis.", {
          exact: false,
        }),
      ).toHaveCount(0);
    }
  }
  await nav(page, "Hasil Laboratorium");
  await page
    .getByLabel("Tampilkan", { exact: true })
    .selectOption({ label: "Hematologi" });
  await page.getByRole("button", { name: "Kelola tes kategori" }).click();
  await expect(
    page.getByRole("heading", { name: "Master Data", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Cari master").fill("Darah lengkap");
  await expect(page.locator("table tbody")).toContainText(
    "Darah lengkap - DEMO",
  );
  await page.getByLabel("Cari master").fill("Urinalisis lengkap");
  await expect(
    page.getByText("Belum ada master yang cocok.", { exact: true }),
  ).toBeVisible();
  await logout(page);
  await login(page, "registration");
  await nav(page, "Hasil Laboratorium");
  await page
    .getByLabel("Tampilkan", { exact: true })
    .selectOption({ label: "Hematologi" });
  await page.getByRole("button", { name: "Catat tes kategori ini" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Kategori tes")).toHaveValue(
    catalog.categories.find((c: any) => c.code === "HEM").id,
  );
  await dialog.getByRole("button", { name: "Tutup", exact: true }).click();
  await logout(page);
  expect(errors).toEqual([]);
});
test("Submodul daftar kerja, laporan, audit, peran, serta perubahan sandi sendiri berfungsi", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page, "operator");
  await nav(page, "Pencatatan Pemeriksaan");
  for (const label of [
    "Rujukan",
    "Pengambilan dan penerimaan spesimen",
    "Hasil fasilitas mitra",
    "Interpretasi dan diagnosis",
  ]) {
    await page
      .getByLabel("Tampilkan", { exact: true })
      .selectOption({ label: label });
    await expect(
      page.getByRole("heading", { name: label, exact: true }),
    ).toBeVisible();
    await page.getByLabel("Cari daftar kerja").fill("DEMO-SUBMODULE");
    await expect(page.getByRole("alert")).toHaveCount(0);
  }
  await nav(page, "Dokumen dan Laporan");
  for (const label of [
    "Laporan draf",
    "Laporan final",
    "Laporan revisi",
    "Lampiran privat",
    "Laporan asli mitra",
    "Surat rujukan",
  ]) {
    await page
      .getByLabel("Tampilkan", { exact: true })
      .selectOption({ label: label });
    await expect(
      page.getByRole("heading", { name: label, exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
  }
  await logout(page);
  await login(page, "admin");
  await nav(page, "Pengguna dan Pengaturan");
  await page
    .getByLabel("Tampilkan", { exact: true })
    .selectOption({ label: "Kewenangan akun" });
  await expect(
    page.getByRole("heading", { name: "Kewenangan akun", exact: true }),
  ).toBeVisible();
  await expect(page.locator("table tbody tr")).toHaveCount(1);
  await page
    .getByLabel("Tampilkan", { exact: true })
    .selectOption({ label: "Jejak audit" });
  await page.getByLabel("Filter aksi audit").fill("LOGIN");
  await expect(page.locator("table tbody")).toContainText("LOGIN");
  await page
    .getByLabel("Tampilkan", { exact: true })
    .selectOption({ label: "Backup dan layanan lokal" });
  await expect(
    page.getByRole("heading", { name: "Pencadangan & layanan lokal" }),
  ).toBeVisible();
  const selfRole = tag + "-self",
    me = await (await page.request.get("/api/auth/me")).json();
  const created = await page.request.post("/api/users", {
    headers: { Origin: "http://localhost:5173", "X-CSRF-Token": me.csrf },
    data: {
      username: "DEMO." + selfRole,
      name: "DEMO submodul akun",
      password: process.env.DEMO_PASSWORD,
      role: "admin",
      categories: [],
    },
  });
  expect(created.status()).toBe(201);
  await logout(page);
  await login(page, selfRole);
  await nav(page, "Pasien");
  await page
    .getByLabel("Tampilkan", { exact: true })
    .selectOption({ label: "Kemungkinan pasien ganda" });
  await expect(
    page.getByRole("heading", {
      name: "Kemungkinan pasien ganda",
      exact: true,
    }),
  ).toBeVisible();
  await nav(page, "Pengguna dan Pengaturan");
  await page
    .getByLabel("Tampilkan", { exact: true })
    .selectOption({ label: "Akun dan sesi saya" });
  await expect(
    page.getByRole("heading", { name: "Sesi aktif saya" }),
  ).toBeVisible();
  const newPassword = "DEMO sandi baru " + tag;
  await page
    .getByLabel("Kata sandi saat ini", { exact: true })
    .fill(process.env.DEMO_PASSWORD!);
  await page.getByLabel("Kata sandi baru", { exact: true }).fill(newPassword);
  await page
    .getByLabel("Ulangi kata sandi baru", { exact: true })
    .fill("DEMO konfirmasi berbeda");
  await page.getByRole("button", { name: "Ubah kata sandi saya" }).click();
  await expect(
    page.getByText("Konfirmasi kata sandi tidak sama", { exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("Ulangi kata sandi baru", { exact: true })
    .fill(newPassword);
  await page.getByRole("button", { name: "Ubah kata sandi saya" }).click();
  await expect(
    page.getByText("Kata sandi diubah dan sesi lain dicabut", { exact: true }),
  ).toBeVisible();
  await logout(page);
  await login(page, selfRole, newPassword);
  await logout(page);
  expect(errors).toEqual([]);
});
test("Administrator membuat akun petugas; input dan penilaian hasil oleh akun berbeda", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const suffix = "clinical-" + tag,
    doctorUsername = suffix + "-doctor",
    nurseUsername = suffix + "-nurse";
  const doctorName = "DEMO dokter " + suffix,
    nurseName = "DEMO perawat " + suffix;
  await login(page, "admin");
  const catalog = await (await page.request.get("/api/catalog")).json();
  const definition = catalog.tests.find(
    (t: any) => t.name === "Darah lengkap - DEMO" && t.active,
  );
  const category = catalog.categories.find(
    (c: any) => c.id === definition.categoryId,
  );
  await nav(page, "Pengguna dan Pengaturan");
  await page
    .getByLabel("Tampilkan", { exact: true })
    .selectOption({ label: "Pengguna" });
  for (const [username, name] of [
    [doctorUsername, doctorName],
    [nurseUsername, nurseName],
  ]) {
    await page.getByRole("button", { name: "Tambah Pengguna" }).click();
    const dialog = page.getByRole("dialog", { name: "Pengguna baru" });
    await dialog
      .getByLabel("Nama pengguna", { exact: true })
      .fill("DEMO." + username);
    await dialog.getByLabel("Nama petugas", { exact: true }).fill(name);
    await dialog
      .getByLabel("Kata sandi", { exact: true })
      .fill(process.env.DEMO_PASSWORD!);
    await expect(dialog.getByLabel("Peran", { exact: true })).toHaveValue(
      "Administrator",
    );
    await expect(
      dialog.getByRole("checkbox", { name: category.name, exact: true }),
    ).toHaveCount(0);
    await expect(dialog).toContainText("Seluruh akun dapat mengelola pasien");
    await dialog.getByRole("button", { name: "Simpan Pengguna" }).click();
    await expect(dialog).not.toBeVisible();
    await page.getByLabel("Cari pengguna").fill("DEMO." + username);
    await expect(page.locator("table tbody")).toContainText(name);
    await expect(page.locator("table tbody")).toContainText("Administrator");
  }
  await logout(page);
  await login(page, "registration");
  const me = await (await page.request.get("/api/auth/me")).json();
  const created = await page.request.post("/api/patients", {
    headers: { Origin: "http://localhost:5173", "X-CSRF-Token": me.csrf },
    data: {
      name: "DEMO pasien " + suffix,
      birthDate: "1990-01-01",
      sex: "female",
    },
  });
  expect(created.status()).toBe(201);
  const patient = (await created.json()).patient;
  await page
    .getByRole("button", { name: "Catat Pemeriksaan", exact: true })
    .click();
  const create = page.getByRole("dialog");
  await create.getByLabel("Cari pasien", { exact: true }).fill(patient.name);
  await expect(
    create
      .getByLabel("Pilih pasien")
      .locator("option")
      .filter({ hasText: patient.name }),
  ).toHaveCount(1);
  await create.getByLabel("Pilih pasien").selectOption(patient.id);
  await create
    .getByLabel("Petugas input")
    .selectOption({ label: nurseName + " · Administrator" });
  await create.getByPlaceholder("Cari tes…").fill("Darah lengkap");
  await create
    .locator(".test-picker label")
    .filter({ hasText: "Darah lengkap - DEMO" })
    .getByRole("checkbox")
    .check();
  await create
    .getByRole("button", { name: "Buat Catatan Pemeriksaan" })
    .click();
  await expect(page.locator(".sticky-identity")).toContainText(patient.name);
  await logout(page);
  await login(page, nurseUsername);
  await expect(page.locator(".account")).toContainText("Administrator");
  await expect(
    page.getByRole("heading", { name: "Ringkasan", exact: true }),
  ).toBeVisible();
  await page
    .locator(".stat-action")
    .filter({ hasText: "Pemeriksaan draf" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Pencatatan Pemeriksaan", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Cari pemeriksaan").fill(patient.name);
  await page.getByRole("button", { name: "Buka", exact: true }).click();
  const result = page.locator(".result-section");
  for (const parameter of definition.parameters)
    await result
      .getByLabel("Status " + parameter.name, { exact: true })
      .selectOption("not_tested");
  await result
    .getByLabel("Status Hb", { exact: true })
    .selectOption("available");
  await result.getByLabel("Nilai Hb", { exact: true }).fill("13");
  await result.getByRole("button", { name: "Simpan Hasil" }).click();
  await expect(
    result.getByRole("button", { name: "Simpan Hasil" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Finalisasi", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Tambah Spesimen" }).click();
  const specimenDialog = page.getByRole("dialog");
  await specimenDialog
    .getByLabel("Nomor / label spesimen")
    .fill("DEMO-ROLE-" + suffix);
  await specimenDialog.getByLabel("Jenis spesimen").selectOption("darah_utuh");
  await specimenDialog.getByLabel("Waktu pengambilan").fill("2026-10-08T09:00");
  await specimenDialog
    .getByLabel("Waktu penerimaan (opsional)")
    .fill("2026-10-08T09:05");
  await specimenDialog.getByLabel("Petugas pengambilan").fill(nurseName);
  await specimenDialog
    .getByLabel("Kondisi sampel")
    .fill("DEMO sampel sintetis");
  await specimenDialog
    .getByRole("checkbox", { name: "Darah lengkap - DEMO", exact: true })
    .check();
  await specimenDialog.getByRole("button", { name: "Simpan Spesimen" }).click();
  await expect(specimenDialog).not.toBeVisible();
  await page.getByRole("button", { name: "Kirim untuk Verifikasi" }).click();
  await expect(
    page.getByText("Menunggu verifikasi", { exact: true }),
  ).toBeVisible();
  await logout(page);
  await login(page, doctorUsername);
  await expect(page.locator(".account")).toContainText("Administrator");
  await expect(
    page.getByRole("heading", { name: "Ringkasan", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Notifikasi pekerjaan/ }).click();
  await expect(
    page.getByRole("dialog", { name: "Notifikasi pekerjaan" }),
  ).toContainText("Hasil menunggu tinjauan Anda");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Buka pemeriksaan" })
    .first()
    .click();
  await expect(page.getByRole("button", { name: "Simpan Hasil" })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("button", { name: "Tambah Spesimen" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Kembalikan ke Draf" }).click();
  const returned = page.getByRole("dialog");
  await returned
    .getByLabel("Alasan (wajib)")
    .fill("DEMO mohon periksa identitas sampel");
  await returned
    .getByRole("button", { name: "Simpan Perubahan Status" })
    .click();
  await expect(returned).not.toBeVisible();
  await logout(page);
  await login(page, nurseUsername);
  await page.getByRole("button", { name: /Notifikasi pekerjaan/ }).click();
  const notices = page.getByRole("dialog", { name: "Notifikasi pekerjaan" });
  await expect(notices).toContainText(
    "Petugas penilai meminta perbaikan hasil",
  );
  await notices
    .getByRole("button", { name: "Buka pemeriksaan" })
    .first()
    .click();
  await expect(
    page.getByText(/DEMO mohon periksa identitas sampel/).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "Kirim untuk Verifikasi" }).click();
  await expect(
    page.getByText("Menunggu verifikasi", { exact: true }),
  ).toBeVisible();
  await logout(page);
  await login(page, doctorUsername);
  await nav(page, "Verifikasi");
  await page.getByLabel("Cari pemeriksaan").fill(patient.name);
  await page.getByRole("button", { name: "Buka", exact: true }).click();
  await page.getByRole("button", { name: "Setujui Tes", exact: true }).click();
  await page.getByRole("dialog").getByRole("checkbox").check();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Simpan Tinjauan" })
    .click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await page
    .getByRole("button", { name: "Tambah Catatan", exact: true })
    .click();
  const note = page.getByRole("dialog");
  await note.getByLabel("Jenis catatan").selectOption("diagnosis");
  await note
    .getByLabel("Isi catatan")
    .fill("DEMO catatan dokter saat tinjauan");
  await note.getByLabel("Sumber catatan").fill("DEMO internal");
  await note.getByRole("button", { name: "Simpan Catatan" }).click();
  await expect(note).not.toBeVisible();
  await expect(page.locator("#record-notes")).toContainText(
    "DEMO catatan dokter saat tinjauan",
  );
  await page.getByRole("button", { name: "Finalisasi", exact: true }).click();
  const finalize = page.getByRole("dialog");
  await finalize.getByRole("checkbox").check();
  await finalize.getByRole("button", { name: "Sahkan Laporan" }).click();
  await expect(finalize).not.toBeVisible();
  await expect(page.getByText("Final", { exact: true })).toBeVisible();
  await expect(
    page.getByText(doctorName, { exact: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Simpan Hasil", exact: true }),
  ).toHaveCount(0);
  await logout(page);
  expect(errors).toEqual([]);
});

test("Seluruh akun memiliki dashboard dan modul yang sama, responsif dan dapat diakses", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await mkdir("private/qa-workspaces", { recursive: true });
  for (const role of ["doctor", "nurse"]) {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await login(page, role);
    const dashboard = "Ringkasan";
    const summary = await (await page.request.get("/api/summary")).json();
    await expect(page.locator(".stat-action")).toHaveCount(4);
    const labels = [
      "Pasien terdaftar",
      "Pemeriksaan draf",
      "Menunggu verifikasi",
      "Laporan final",
    ];
    const keys = ["patients", "draft", "pending", "final"];
    for (let i = 0; i < keys.length; i++)
      await expect(
        page
          .locator(".stat-action")
          .filter({ hasText: labels[i] })
          .locator("strong"),
      ).toHaveText(String(summary[keys[i]]).padStart(2, "0"));
    const buttons = page.locator(".sidebar nav").getByRole("button");
    await expect(buttons).toHaveCount(10);
    await expect(page.locator(".sidebar .nav-group")).toHaveCount(3);
    await expect(
      page.locator(".submodule-nav, .sidebar-submodules, .tabs"),
    ).toHaveCount(0);
    await expect(
      page
        .locator(".sidebar nav")
        .getByRole("button", { name: "Pengguna dan Pengaturan", exact: true }),
    ).toHaveCount(1);
    if (role === "nurse") {
      await expect(
        page
          .locator(".sidebar nav")
          .getByRole("button", { name: "Verifikasi", exact: true }),
      ).toHaveCount(1);
      await expect(
        page
          .locator(".sidebar nav")
          .getByRole("button", { name: "Aturan Klinis", exact: true }),
      ).toHaveCount(0);
      await page
        .locator(".stat-action")
        .filter({ hasText: "Pemeriksaan draf" })
        .click();
      await expect(page.getByLabel("Tampilkan", { exact: true })).toHaveValue(
        "all",
      );
      const list = await (
        await page.request.post("/api/records/search", {
          headers: {
            Origin: "http://localhost:5173",
            "X-CSRF-Token": (
              await (await page.request.get("/api/auth/me")).json()
            ).csrf,
          },
          data: {
            status: "draft",
          },
        })
      ).json();
      await expect(page.locator(".section-heading .badge")).toHaveText(
        list.total + " catatan",
      );
      await page.goto("/#/verify/pending");
      await page.reload();
      await expect(
        page.getByRole("heading", { name: "Verifikasi", exact: true }),
      ).toBeVisible();
    } else {
      await expect(
        page
          .locator(".sidebar nav")
          .getByRole("button", { name: "Pencatatan Pemeriksaan", exact: true }),
      ).toHaveCount(1);
      await expect(
        page.getByRole("button", { name: "Catat Pemeriksaan", exact: true }),
      ).toHaveCount(1);
      await page
        .locator(".stat-action")
        .filter({ hasText: "Menunggu verifikasi" })
        .click();
      await expect(
        page.getByRole("heading", { name: "Verifikasi", exact: true }),
      ).toBeVisible();
    }
    await nav(page, "Pengguna dan Pengaturan");
    await expect(page.getByLabel("Tampilkan", { exact: true })).toContainText(
      "Akun dan sesi saya",
    );
    await expect(
      page.getByRole("button", { name: "Tambah Pengguna" }),
    ).toHaveCount(1);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      await nav(page, dashboard);
      await expect(page.locator(".stat-action")).toHaveCount(4);
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
        )
        .toBe(true);
      const accessibility = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      expect(accessibility.violations).toEqual([]);
      await page.screenshot({
        path: `private/qa-workspaces/${role}-${width}.png`,
        fullPage: true,
      });
    }
    await logout(page);
  }
  expect(errors).toEqual([]);
});

test("Admin mengganti penugasan dan membuka pembatasan login; perawat menerima pekerjaan", async ({
  page,
  browser,
}) => {
  await login(page, "admin");
  const admin = await (await page.request.get("/api/auth/me")).json();
  const username = "DEMO.assigned-" + tag,
    name = "DEMO perawat penugasan " + tag;
  const headers = {
    Origin: "http://localhost:5173",
    "X-CSRF-Token": admin.csrf,
  };
  const userResponse = await page.request.post("/api/users", {
    headers,
    data: {
      username,
      name,
      role: "admin",
      categories: [],
      password: process.env.DEMO_PASSWORD,
    },
  });
  expect(userResponse.status()).toBe(201);
  await logout(page);
  await login(page, "registration");
  const registration = await (await page.request.get("/api/auth/me")).json(),
    staff = await (await page.request.get("/api/staff")).json(),
    catalog = await (await page.request.get("/api/catalog")).json();
  expect(Array.isArray(staff)).toBe(true);
  expect(staff.length).toBeGreaterThan(0);
  expect(staff.every((u: any) => u.role === "admin")).toBe(true);
  const regHeaders = {
    Origin: "http://localhost:5173",
    "X-CSRF-Token": registration.csrf,
  };
  const patientResponse = await page.request.post("/api/patients", {
    headers: regHeaders,
    data: {
      name: "DEMO pasien penugasan " + tag,
      birthDate: "1990-01-01",
      sex: "female",
    },
  });
  expect(patientResponse.status()).toBe(201);
  const patient = (await patientResponse.json()).patient;
  const recordResponse = await page.request.post("/api/records", {
    headers: regHeaders,
    data: {
      patientId: patient.id,
      examinedAt: new Date().toISOString(),
      assignedToId: staff.find((u: any) => u.role === "admin").id,
      referral: { type: "self" },
      testIds: [catalog.tests.find((t: any) => t.code === "DEMO-CBC").id],
      panelIds: [],
    },
  });
  expect(recordResponse.status()).toBe(201);
  const record = await recordResponse.json();
  await logout(page);
  await login(page, "admin");
  await nav(page, "Pengguna dan Pengaturan");
  await page
    .getByLabel("Tampilkan", { exact: true })
    .selectOption({ label: "Penugasan petugas input" });
  await page
    .getByLabel("Cari nomor pemeriksaan untuk penugasan")
    .fill(record.number);
  await expect(page.locator("table tbody")).toContainText(patient.name);
  await page
    .getByRole("button", { name: "Ganti petugas", exact: true })
    .click();
  const assignment = page.getByRole("dialog", { name: "Ganti petugas input" });
  await assignment
    .getByLabel("Petugas input baru")
    .selectOption({ label: name + " · Administrator" });
  await assignment
    .getByLabel("Alasan perubahan penugasan")
    .fill("DEMO pergantian jadwal");
  await assignment.getByRole("button", { name: "Simpan penugasan" }).click();
  await expect(assignment).not.toBeVisible();
  await expect(page.locator("table tbody")).toContainText(name);
  const anonymous = await browser.newContext({
    baseURL: "http://localhost:5173",
  });
  for (let i = 0; i < 5; i++) {
    const failed = await anonymous.request.post("/api/auth/login", {
      headers: { Origin: "http://localhost:5173" },
      data: { username, password: "DEMO-password-salah" },
    });
    expect(failed.status()).toBe(401);
  }
  const blockedPage = await anonymous.newPage();
  await blockedPage.goto("/");
  await blockedPage.getByLabel("Nama pengguna", { exact: true }).fill(username);
  await blockedPage
    .getByLabel("Kata sandi", { exact: true })
    .fill(process.env.DEMO_PASSWORD!);
  await blockedPage.getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(blockedPage.getByText(/Coba lagi dalam/)).toBeVisible();
  await expect(
    blockedPage.getByRole("button", { name: "Masuk", exact: true }),
  ).toBeDisabled();
  await page
    .getByLabel("Tampilkan", { exact: true })
    .selectOption({ label: "Pengguna" });
  await page.getByLabel("Cari pengguna").fill(username);
  await expect(page.locator("table tbody")).toContainText("Login dibatasi");
  await page
    .getByRole("button", { name: "Buka pembatasan login", exact: true })
    .click();
  const unlock = page.getByRole("dialog", { name: "Buka pembatasan login" });
  await unlock
    .getByLabel("Alasan membuka pembatasan")
    .fill("DEMO pemulihan akun");
  await unlock
    .getByRole("button", { name: "Buka pembatasan", exact: true })
    .click();
  await expect(unlock).not.toBeVisible();
  await expect(page.locator("table tbody")).not.toContainText("Login dibatasi");
  await blockedPage.reload();
  await blockedPage.getByLabel("Nama pengguna", { exact: true }).fill(username);
  await blockedPage
    .getByLabel("Kata sandi", { exact: true })
    .fill(process.env.DEMO_PASSWORD!);
  await blockedPage.getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(
    blockedPage.getByRole("heading", {
      name: "Ringkasan",
      exact: true,
    }),
  ).toBeVisible();
  await blockedPage
    .getByRole("button", { name: /Notifikasi pekerjaan/ })
    .click();
  await expect(blockedPage.getByRole("dialog")).toContainText(record.number);
  await blockedPage
    .getByRole("dialog")
    .getByRole("button", { name: "Buka pemeriksaan" })
    .click();
  await expect(blockedPage.locator(".sticky-identity")).toContainText(
    patient.name,
  );
  await expect(
    blockedPage.getByRole("button", { name: "Kirim untuk Verifikasi" }),
  ).toBeVisible();
  await anonymous.close();
  await logout(page);
});
