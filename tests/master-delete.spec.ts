import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
async function nav(page: Page, name: string) {
  await page
    .locator(".sidebar nav")
    .getByRole("button", { name, exact: true })
    .click();
}
async function remove(page: Page) {
  const modal = page.getByRole("dialog");
  await expect(modal).toContainText(
    "Riwayat pemeriksaan dan laporan pasien tetap tersimpan",
  );
  await expect(
    modal.getByRole("button", { name: "Hapus master", exact: true }),
  ).toBeDisabled();
  await modal
    .getByRole("checkbox", { name: "Saya yakin menghapus master ini" })
    .check();
  await modal
    .getByRole("button", { name: "Hapus master", exact: true })
    .click();
  await expect(modal).not.toBeVisible();
}
test("Submodul ganda ditolak dan hapus dari dashboard maupun Master Data menghilangkan pilihan tes", async ({
  page,
}) => {
  const tag = "DEMO-DELETE-UI-" + Date.now(),
    errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto("/");
  await page
    .getByLabel("Nama pengguna", { exact: true })
    .fill("DEMO.admin_nurse");
  await page
    .getByLabel("Kata sandi", { exact: true })
    .fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(
    page.getByRole("heading", {
      name: "Ringkasan",
      exact: true,
    }),
  ).toBeVisible();
  const session = await (await page.request.get("/api/auth/me")).json();
  async function send(path: string, data: any) {
    const response = await page.request.post("/api" + path, {
      headers: {
        Origin: "http://localhost:5173",
        "X-CSRF-Token": session.csrf,
      },
      data,
    });
    expect(response.status(), await response.text()).toBe(201);
    return response.json();
  }
  await nav(page, "Master Data");
  await page
    .getByLabel("Tampilkan", { exact: true }).selectOption({ label: "Kategori" });
  async function createCategory(name = tag + " submodul", code = tag + "-CAT") {
    await page
      .getByRole("button", { name: "Tambah Kategori", exact: true })
      .click();
    const modal = page.getByRole("dialog");
    await modal.getByLabel("Nama", { exact: true }).fill(name);
    await modal.getByLabel("Kode internal").fill(code);
    await modal.getByLabel("Kelompok pemeriksaan").selectOption("radiology");
    await modal
      .getByRole("button", { name: "Simpan Kategori", exact: true })
      .click();
    return modal;
  }
  await expect(await createCategory()).not.toBeVisible();
  const duplicate = await createCategory(
    "  " + (tag + " submodul").toUpperCase() + "  ",
    tag + "-ANOTHER",
  );
  await expect(duplicate.getByRole("alert")).toContainText(
    "Nama atau kode master sudah ada",
  );
  await duplicate.getByRole("button", { name: "Batal", exact: true }).click();
  const catalog = await (await page.request.get("/api/catalog")).json();
  const category = catalog.categories.find(
    (item: any) => item.code === tag + "-CAT",
  );
  const definition = await send("/catalog/tests", {
    name: tag + " tes",
    code: tag + "-TEST",
    categoryId: category.id,
    parameters: [{ key: "finding", name: "Temuan DEMO", type: "text" }],
  });
  await nav(page, "Ringkasan");
  await page.getByRole("button", { name: /^Radiologi.*tes tersedia/ }).click();
  await page
    .getByLabel("Kategori pemeriksaan tersedia")
    .selectOption(category.id);
  await expect(
    page.getByRole("button", { name: "Catat " + definition.name, exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Hapus tes " + definition.name, exact: true })
    .click();
  await remove(page);
  await expect(
    page.getByRole("button", { name: "Catat " + definition.name, exact: true }),
  ).toHaveCount(0);
  // An empty submodule remains selectable, so it can still be deleted from this module.
  await page
    .getByLabel("Kategori pemeriksaan tersedia")
    .selectOption(category.id);
  await page
    .getByRole("button", { name: "Hapus submodul", exact: true })
    .click();
  await remove(page);
  await expect(
    page
      .getByLabel("Kategori pemeriksaan tersedia")
      .locator(`option[value="${category.id}"]`),
  ).toHaveCount(0);
  await nav(page, "Master Data");
  await page
    .getByLabel("Tampilkan", { exact: true }).selectOption({ label: "Kategori" });
  await page.getByLabel("Cari master").fill(tag);
  await expect(page.locator("tbody tr")).toHaveCount(0);
  await expect(await createCategory()).not.toBeVisible();
  const row = page.locator("tbody tr").filter({ hasText: tag + " submodul" });
  await expect(row).toHaveCount(1);
  await row.getByRole("button", { name: "Hapus", exact: true }).click();
  await remove(page);
  await expect(row).toHaveCount(0);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Keluar", exact: true }).click();
  expect(errors).toEqual([]);
});
