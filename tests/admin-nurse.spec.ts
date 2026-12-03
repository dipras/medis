import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdir } from "node:fs/promises";
async function login(page: Page, username: string) {
  await page.goto("/");
  await page.getByLabel("Nama pengguna", { exact: true }).fill(username);
  await page
    .getByLabel("Kata sandi", { exact: true })
    .fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Keluar", exact: true }),
  ).toBeVisible();
}
async function logout(page: Page) {
  await page.getByRole("button", { name: "Keluar", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Masuk ke ruang kerja" }),
  ).toBeVisible();
}
async function nav(page: Page, name: string) {
  if (await page.getByRole("button", { name: "Buka menu" }).isVisible())
    await page.getByRole("button", { name: "Buka menu" }).click();
  await page
    .locator(".sidebar nav")
    .getByRole("button", { name, exact: true })
    .click();
}
test("Satu akun Administrator mengelola aplikasi, mencatat hasil dan mengirim ke dokter", async ({
  page,
}) => {
  const tag = "DEMO-COMBINED-UI-" + Date.now(),
    username = "DEMO." + tag,
    errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await login(page, "DEMO.admin");
  await nav(page, "Pengguna dan Pengaturan");
  await page
    .getByLabel("Tampilkan", { exact: true })
    .selectOption({ label: "Pengguna" });
  await page.getByRole("button", { name: "Tambah Pengguna" }).click();
  let dialog = page.getByRole("dialog", { name: "Pengguna baru" });
  await dialog.getByLabel("Nama pengguna", { exact: true }).fill(username);
  await dialog.getByLabel("Nama petugas", { exact: true }).fill(tag);
  await dialog
    .getByLabel("Kata sandi", { exact: true })
    .fill(process.env.DEMO_PASSWORD!);
  await expect(dialog.getByLabel("Peran", { exact: true })).toHaveValue(
    "Administrator",
  );
  await expect(dialog).toContainText("Seluruh akun dapat mengelola pasien");
  await dialog.getByRole("button", { name: "Simpan Pengguna" }).click();
  await expect(dialog).not.toBeVisible();
  await logout(page);
  await login(page, username);
  await expect(
    page.getByRole("heading", {
      name: "Ringkasan",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.locator(".sidebar nav").getByRole("button")).toHaveCount(
    10,
  );
  await expect(page.locator(".account")).toContainText("Administrator");
  await expect(page.locator(".examination-module")).toHaveCount(4);
  await nav(page, "Pasien");
  await page.getByRole("button", { name: "Pasien Baru", exact: true }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nama pasien", { exact: true }).fill(tag);
  await dialog.getByLabel("Tanggal lahir", { exact: true }).fill("1990-01-01");
  await dialog
    .getByLabel("Jenis kelamin", { exact: true })
    .selectOption("female");
  await dialog
    .getByRole("button", { name: "Simpan Pasien", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  const combined = await (await page.request.get("/api/auth/me")).json();
  const found = await page.request.post("/api/patients/search", {
    headers: { Origin: "http://localhost:5173", "X-CSRF-Token": combined.csrf },
    data: { q: tag },
  });
  expect(found.status()).toBe(201);
  const patient = (await found.json()).items.find(
    (item: any) => item.name === tag,
  );
  expect(patient).toBeTruthy();
  await nav(page, "Pengguna dan Pengaturan");
  const tabs = page.getByLabel("Tampilkan", { exact: true });
  await tabs.selectOption({ label: "Pengguna" });
  await expect(
    page.getByRole("button", { name: "Tambah Pengguna" }),
  ).toBeVisible();
  await tabs.selectOption({ label: "Jejak audit" });
  await expect(
    page.getByRole("heading", { name: "Jejak audit", exact: true }),
  ).toBeVisible();
  await tabs.selectOption({ label: "Backup dan layanan lokal" });
  await expect(
    page.getByRole("heading", {
      name: "Pencadangan & layanan lokal",
      exact: true,
    }),
  ).toBeVisible();
  await tabs.selectOption({ label: "Penugasan petugas input" });
  await expect(
    page.getByRole("heading", { name: "Penugasan petugas input", exact: true }),
  ).toBeVisible();
  await nav(page, "Master Data");
  await page
    .getByLabel("Tampilkan", { exact: true })
    .selectOption({ label: "Fasilitas" });
  await expect(
    page.getByRole("button", { name: "Tambah Fasilitas" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Aturan hasil kritis", exact: true }),
  ).toHaveCount(0);
  await nav(page, "Ringkasan");
  await page
    .getByRole("button", { name: "Catat Pemeriksaan", exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Cari pasien", { exact: true }).fill(tag);
  await dialog.getByLabel("Pilih pasien").selectOption(patient.id);
  expect(
    await dialog.getByLabel("Petugas input").locator("option").count(),
  ).toBeGreaterThan(1);
  await expect(dialog.getByLabel("Petugas input")).toContainText(
    "Administrator",
  );
  await dialog.getByRole("checkbox", { name: /Thorax - DEMO/ }).check();
  await dialog
    .getByLabel("Petugas penilai", { exact: true })
    .selectOption({ label: "Dokter - DEMO" });
  await dialog
    .getByRole("button", { name: "Buat Catatan Pemeriksaan" })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(
    page.getByText("Petugas penilai: Dokter - DEMO", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Pilih / Ganti Penilai", exact: true })
    .click();
  const doctorAssignment = page.getByRole("dialog", {
    name: "Pilih petugas penilai",
  });
  await doctorAssignment
    .getByLabel("Petugas penilai", { exact: true })
    .selectOption({ label: "Dokter - DEMO" });
  await doctorAssignment
    .getByLabel("Alasan pemilihan atau perubahan penilai")
    .fill("Konfirmasi dokter tujuan DEMO");
  await doctorAssignment
    .getByRole("button", { name: "Simpan Penilai", exact: true })
    .click();
  await expect(doctorAssignment).not.toBeVisible();
  const result = page.locator(".result-section");
  await result
    .getByLabel("Status temuan", { exact: true })
    .selectOption("available");
  await result
    .getByLabel("Nilai temuan", { exact: true })
    .fill("Temuan sintetis DEMO dari akun gabungan");
  await result
    .getByRole("button", { name: "Simpan Hasil", exact: true })
    .click();
  await expect(
    result.getByRole("button", { name: "Simpan Hasil", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Setujui Tes", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Finalisasi", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Kirim untuk Verifikasi" }).click();
  await expect(
    page.getByText("Menunggu verifikasi", { exact: true }),
  ).toBeVisible();
  await nav(page, "Ringkasan");
  await expect(
    page
      .locator(".stat-action")
      .filter({ hasText: "Menunggu verifikasi" })
      .locator("strong"),
  ).toHaveText(
    String(
      (await (await page.request.get("/api/summary")).json()).pending,
    ).padStart(2, "0"),
  );
  await mkdir("artifacts/admin-nurse", { recursive: true });
  await page.screenshot({
    path: "artifacts/admin-nurse/dashboard-1440.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 900 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: "artifacts/admin-nurse/dashboard-390.png",
    fullPage: true,
  });
  await logout(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await login(page, "DEMO.doctor");
  await nav(page, "Verifikasi");
  await page.getByLabel("Cari pemeriksaan", { exact: true }).fill(tag);
  await page.getByRole("button", { name: "Buka", exact: true }).click();
  for (const [kind, text] of [
    ["diagnosis", "Diagnosis sintetis DEMO"],
    ["recommendation", "Rekomendasi tindakan sintetis DEMO"],
  ]) {
    await page
      .getByRole("button", { name: "Tambah Catatan", exact: true })
      .click();
    const note = page.getByRole("dialog", { name: "Catatan klinis" });
    await note.getByLabel("Jenis catatan").selectOption(kind);
    await note.getByLabel("Isi catatan").fill(text);
    await note.getByLabel("Sumber catatan").fill("Penilaian sintetis DEMO");
    await note
      .getByRole("button", { name: "Simpan Catatan", exact: true })
      .click();
    await expect(note).not.toBeVisible();
    await expect(page.getByText(text, { exact: true })).toBeVisible();
  }
  await page.getByRole("button", { name: "Setujui Tes", exact: true }).click();
  const review = page.getByRole("dialog", {
    name: "Setujui tes Thorax - DEMO",
  });
  await review.getByRole("checkbox").check();
  await review
    .getByRole("button", { name: "Simpan Tinjauan", exact: true })
    .click();
  await expect(review).not.toBeVisible();
  await page.getByRole("button", { name: "Finalisasi", exact: true }).click();
  const finalize = page.getByRole("dialog", { name: "Finalisasi laporan" });
  await finalize.getByRole("checkbox").check();
  await finalize
    .getByRole("button", { name: "Sahkan Laporan", exact: true })
    .click();
  await expect(finalize).not.toBeVisible();
  await expect(page.locator(".detail-header")).toContainText("Final");
  await expect(
    page.getByText("Diagnosis sintetis DEMO", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Rekomendasi tindakan sintetis DEMO", { exact: true }),
  ).toBeVisible();
  await logout(page);
  expect(errors).toEqual([]);
});
