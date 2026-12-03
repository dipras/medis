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
async function send(page: Page, path: string, data: any, method = "POST") {
  const session = await (await page.request.get("/api/auth/me")).json();
  const response = await page.request.fetch("/api" + path, {
    method,
    headers: { Origin: "http://localhost:5173", "X-CSRF-Token": session.csrf },
    data,
  });
  expect(response.status(), await response.text()).toBeLessThan(300);
  return response.json();
}
test("Perawat mengelola master, memilih modul dinamis dan input; dokter memverifikasi tes baru", async ({
  page,
}) => {
  const tag = "DEMO-MODULE-UI-" + Date.now(),
    errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await login(page, "DEMO.registration");
  const patient = (
    await send(page, "/patients", {
      name: tag,
      birthDate: "1990-01-01",
      sex: "female",
    })
  ).patient;
  await logout(page);
  await login(page, "DEMO.nurse");
  await expect(page.locator(".examination-module")).toHaveCount(4);
  await page.getByRole("button", { name: "Kelola master pemeriksaan" }).click();
  await expect(
    page.getByRole("heading", { name: "Master Data", exact: true }),
  ).toBeVisible();
  const tabs = page.getByLabel("Tampilkan", { exact: true });
  await expect(tabs.locator("option")).toHaveCount(8);
  await expect(
    tabs.locator("option", { hasText: "Pedoman AI lokal" }),
  ).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: "Tambah Fasilitas" }),
  ).toHaveCount(0);
  await tabs.selectOption("categories");
  await page.getByRole("button", { name: "Tambah Kategori" }).click();
  let dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Nama", { exact: true })
    .fill(tag + " kategori radiologi");
  await dialog.getByLabel("Kode internal").fill(tag + "-RAD");
  await dialog.getByLabel("Kelompok pemeriksaan").selectOption("radiology");
  await dialog.getByRole("button", { name: "Simpan Kategori" }).click();
  await expect(dialog).not.toBeVisible();
  await tabs.selectOption("templates");
  await page.getByRole("button", { name: "Tambah Templat" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nama", { exact: true }).fill(tag + " templat");
  await dialog.getByLabel("Kode internal").fill(tag + "-TPL");
  await dialog.getByLabel("Nama parameter").fill("Temuan sintetis DEMO");
  await dialog.getByLabel("Bentuk hasil").selectOption("narrative");
  await dialog.getByRole("button", { name: "Simpan Templat" }).click();
  await expect(dialog).not.toBeVisible();
  await tabs.selectOption("tests");
  await page.getByRole("button", { name: "Tambah Tes", exact: true }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nama", { exact: true }).fill(tag + " radiologi");
  await dialog.getByLabel("Kode internal").fill(tag + "-TEST-RAD");
  await dialog
    .getByLabel("Kategori", { exact: true })
    .selectOption({ label: tag + " kategori radiologi" });
  await dialog
    .getByLabel("Templat hasil (opsional)")
    .selectOption({ label: tag + " templat" });
  await dialog.getByRole("button", { name: "Simpan Tes" }).click();
  await expect(dialog).not.toBeVisible();
  await tabs.selectOption("panels");
  await page.getByRole("button", { name: "Tambah Panel" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nama", { exact: true }).fill(tag + " panel");
  await dialog.getByLabel("Kode internal").fill(tag + "-PANEL");
  await dialog
    .getByRole("checkbox", { name: tag + " radiologi", exact: true })
    .check();
  await dialog.getByRole("button", { name: "Simpan Panel" }).click();
  await expect(dialog).not.toBeVisible();
  let catalog = await (await page.request.get("/api/catalog")).json();
  const rad = catalog.tests.find((t: any) => t.code === tag + "-TEST-RAD"),
    template = catalog.templates.find((t: any) => t.code === tag + "-TPL");
  const created: Record<string, any> = { radiology: rad };
  for (const [key, group, allowedSpecimens] of [
    ["blood", "laboratory", ["serum"]],
    ["laboratory", "laboratory", ["urine"]],
    ["other", "other", []],
  ] as const) {
    const category = await send(page, "/catalog/categories", {
      name: tag + " " + key,
      code: tag + "-CAT-" + key,
      group,
    });
    created[key] = await send(page, "/catalog/tests", {
      name: tag + " " + key,
      code: tag + "-TEST-" + key,
      categoryId: category.id,
      parameters: template.fields,
      templateId: template.id,
      allowedSpecimens,
    });
  }
  await page
    .locator(".sidebar nav")
    .getByRole("button", { name: "Ringkasan", exact: true })
    .click();
  catalog = await (await page.request.get("/api/catalog")).json();
  const labels = {
    blood: "Tes darah",
    laboratory: "Laboratorium lainnya",
    radiology: "Radiologi",
    other: "Tes penunjang",
  };
  for (const [key, label] of Object.entries(labels)) {
    const card = page.locator(".examination-module").filter({
      has: page.locator("strong", { hasText: new RegExp("^" + label + "$") }),
    });
    const expected = catalog.tests.filter((t: any) => {
      if (!t.active || !t.category.active) return false;
      const blood = t.allowedSpecimens.some((s: string) =>
        ["serum", "plasma", "darah_utuh"].includes(s),
      );
      return key === "blood" || key === "laboratory"
        ? t.category.group === "laboratory" &&
            (key === "blood" ? blood : !blood)
        : t.category.group === key;
    }).length;
    await expect(card).toContainText(expected + " tes tersedia");
    await card.click();
    await page.getByLabel("Cari pemeriksaan tersedia").fill(tag);
    await expect(page.locator(".available-examination")).toHaveCount(1);
    await expect(page.locator(".available-examination")).toContainText(
      created[key].name,
    );
  }
  await page
    .locator(".examination-module")
    .filter({ has: page.locator("strong", { hasText: /^Radiologi$/ }) })
    .click();
  await page.getByLabel("Cari pemeriksaan tersedia").fill(tag);
  await send(
    page,
    "/catalog/categories/" + rad.categoryId,
    { name: rad.category.name, active: false },
    "PATCH",
  );
  await page.reload();
  await page
    .locator(".examination-module")
    .filter({ has: page.locator("strong", { hasText: /^Radiologi$/ }) })
    .click();
  await page.getByLabel("Cari pemeriksaan tersedia").fill(tag);
  await expect(page.locator(".available-examination")).toHaveCount(0);
  await send(
    page,
    "/catalog/categories/" + rad.categoryId,
    { name: rad.category.name, active: true },
    "PATCH",
  );
  await page.reload();
  await page
    .locator(".examination-module")
    .filter({ has: page.locator("strong", { hasText: /^Radiologi$/ }) })
    .click();
  await page.getByLabel("Cari pemeriksaan tersedia").fill(tag);
  await expect(page.locator(".available-examination")).toHaveCount(1);
  await mkdir("artifacts/examination-modules", { recursive: true });
  await page.screenshot({
    path: "artifacts/examination-modules/nurse-1440.png",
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
    path: "artifacts/examination-modules/nurse-390.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page
    .getByRole("button", { name: "Catat " + rad.name, exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Modul pemeriksaan")).toHaveValue("radiology");
  await expect(
    dialog.getByRole("checkbox", { name: new RegExp(rad.name) }),
  ).toBeChecked();
  await dialog.getByRole("button", { name: "Batal", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await page
    .getByRole("button", { name: "Catat Pemeriksaan", exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Modul pemeriksaan")).toHaveValue("");
  await expect(dialog.getByLabel("Kategori tes")).toHaveValue("");
  await expect(dialog.locator(".test-picker input:checked")).toHaveCount(0);
  await expect(dialog.getByLabel("Pilih pasien")).toHaveValue("");
  await dialog.getByRole("button", { name: "Batal", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await page
    .getByRole("button", { name: "Catat " + rad.name, exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("checkbox", { name: new RegExp(rad.name) }),
  ).toBeChecked();
  await dialog.getByLabel("Cari pasien").fill(tag);
  await dialog.getByLabel("Pilih pasien").selectOption(patient.id);
  await dialog
    .getByRole("button", { name: "Buat Catatan Pemeriksaan" })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(page.locator(".result-section")).toHaveCount(1);
  await page
    .getByLabel("Status Temuan sintetis DEMO", { exact: true })
    .selectOption("available");
  await page
    .getByLabel("Nilai Temuan sintetis DEMO", { exact: true })
    .fill("Hasil sintetis dari master radiologi baru");
  await page.getByRole("button", { name: "Simpan Hasil", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Simpan Hasil", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Kirim untuk Verifikasi" }).click();
  await expect(
    page.getByText("Menunggu verifikasi", { exact: true }),
  ).toBeVisible();
  await logout(page);
  await login(page, "DEMO.admin");
  const doctor = await send(page, "/users", {
    username: "DEMO." + tag + "doctor",
    name: tag + " dokter",
    role: "admin",
    categories: [rad.categoryId],
    password: process.env.DEMO_PASSWORD,
  });
  await logout(page);
  await login(page, doctor.username);
  await page
    .locator(".sidebar nav")
    .getByRole("button", { name: "Verifikasi", exact: true })
    .click();
  await page.getByLabel("Cari pemeriksaan").fill(tag);
  await page.getByRole("button", { name: "Buka", exact: true }).click();
  await expect(page.getByRole("button", { name: "Simpan Hasil" })).toHaveCount(
    0,
  );
  await expect(page.locator(".result-section")).toContainText(
    "Hasil sintetis dari master radiologi baru",
  );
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
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Jenis catatan").selectOption("interpretation");
  await dialog.getByLabel("Isi catatan").fill("Penilaian dokter sintetis DEMO");
  await dialog.getByLabel("Sumber catatan").fill("DEMO internal");
  await dialog.getByRole("button", { name: "Simpan Catatan" }).click();
  await expect(dialog).not.toBeVisible();
  await page.getByRole("button", { name: "Finalisasi", exact: true }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Sahkan Laporan" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByText("Final", { exact: true })).toBeVisible();
  await logout(page);
  expect(errors).toEqual([]);
});
