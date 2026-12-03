import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdir } from "node:fs/promises";

async function login(page: Page) {
  await page.goto("/");
  await page.getByLabel("Nama pengguna", { exact: true }).fill("DEMO.admin");
  await page
    .getByLabel("Kata sandi", { exact: true })
    .fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Ringkasan", exact: true }),
  ).toBeVisible();
}

test("Pencarian menu: fokus keyboard, hasil, navigasi, dan kembali dari Escape", async ({
  page,
}) => {
  await login(page);
  const trigger = page.getByRole("button", { name: "Cari menu", exact: true });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Cari menu" });
  const input = dialog.getByLabel("Nama menu");
  await expect(input).toBeFocused();
  await input.fill("tidak-ada-menu-ini");
  await expect(
    dialog.getByText("Menu tidak ditemukan", { exact: true }),
  ).toBeVisible();
  await input.fill("pasien");
  await input.press("ArrowDown");
  const patient = dialog.getByRole("button", { name: "Pasien", exact: true });
  await expect(patient).toBeFocused();
  await patient.press("Enter");
  await expect(dialog).not.toBeVisible();
  await expect(page.locator("main h1")).toHaveText("Pasien");
  await trigger.focus();
  await page.keyboard.press("Control+k");
  await expect(input).toBeFocused();
  await input.fill("verifikasi");
  await input.press("Enter");
  await expect(page.locator("main h1")).toHaveText("Verifikasi");
  await trigger.click();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await page.getByRole("button", { name: "AI lokal", exact: true }).click();
  await expect(page.getByLabel("Tampilkan", { exact: true })).toHaveValue(
    "ai-guidelines",
  );
});

test("Dropdown bagian pemeriksaan dan UI ponsel mempertahankan navigasi serta formulir", async ({
  page,
}) => {
  await login(page);
  const me = await (await page.request.get("/api/auth/me")).json();
  const headers = { Origin: "http://localhost:5173", "X-CSRF-Token": me.csrf };
  const catalog = await (await page.request.get("/api/catalog")).json();
  const patientResponse = await page.request.post("/api/patients", {
    headers,
    data: {
      name: "DEMO-UX-" + Date.now(),
      birthDate: "1990-01-01",
      sex: "female",
    },
  });
  expect(patientResponse.ok()).toBeTruthy();
  const patient = (await patientResponse.json()).patient;
  const recordResponse = await page.request.post("/api/records", {
    headers,
    data: {
      patientId: patient.id,
      examinedAt: new Date().toISOString(),
      assignedToId: me.user.id,
      testIds: [
        catalog.tests.find((t: any) => t.active && t.category.active).id,
      ],
      referral: { type: "self" },
    },
  });
  expect(recordResponse.ok()).toBeTruthy();
  const record = await recordResponse.json();
  await page
    .locator("nav")
    .getByRole("button", { name: "Pencatatan Pemeriksaan", exact: true })
    .click();
  await page.getByLabel("Cari pemeriksaan", { exact: true }).fill(patient.name);
  await page.getByRole("button", { name: "Buka", exact: true }).click();
  const picker = page.getByLabel("Ke bagian pemeriksaan", { exact: true });
  await picker.selectOption("ai");
  await expect(page.locator("#record-ai")).toBeFocused();
  await picker.selectOption("documents");
  await expect(page.locator("#record-documents")).toBeFocused();
  await page.setViewportSize({ width: 390, height: 844 });
  await picker.selectOption("results");
  await expect(page.locator("#record-results")).toBeFocused();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(axe.violations).toEqual([]);
  await mkdir("artifacts/workspace", { recursive: true });
  await page.screenshot({
    path: "artifacts/workspace/detail-390.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Buka menu", exact: true }).click();
  await expect(
    page.getByRole("navigation", { name: "Menu utama" }).getByRole("button"),
  ).toHaveCount(10);
  await page
    .locator("nav")
    .getByRole("button", { name: "Ringkasan", exact: true })
    .click();
  await page.screenshot({
    path: "artifacts/workspace/dashboard-390.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Catat Pemeriksaan", exact: true })
    .click();
  const form = page.getByRole("dialog", {
    name: "Pencatatan pemeriksaan",
    exact: true,
  });
  await expect(form).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(form).not.toBeVisible();
  expect(record.id).toBeTruthy();
});
