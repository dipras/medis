import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdir } from "node:fs/promises";
test("Asisten lokal: pedoman disetujui, hasil asli, draf ditinjau, catatan tersimpan dan tampilan ponsel", async ({
  page,
}) => {
  const tag = "DEMO-AI-UI-" + Date.now(),
    errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.getByLabel("Nama pengguna", { exact: true }).fill("DEMO.admin");
  await page
    .getByLabel("Kata sandi", { exact: true })
    .fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Ringkasan", exact: true }),
  ).toBeVisible();
  const me = await (await page.request.get("/api/auth/me")).json();
  const headers = { Origin: "http://localhost:5173", "X-CSRF-Token": me.csrf };
  const catalog = await (await page.request.get("/api/catalog")).json();
  const category = catalog.categories.find(
    (c: { group: string; active: boolean }) =>
      c.active && c.group === "laboratory",
  );
  await page
    .locator(".sidebar nav")
    .getByRole("button", { name: "Master Data", exact: true })
    .click();
  await page
    .getByLabel("Tampilkan", { exact: true })
    .selectOption("ai-guidelines");
  await page
    .getByRole("button", { name: "Tambah Pedoman", exact: true })
    .click();
  const form = page.getByRole("dialog", { name: "Pedoman AI baru" });
  await form.getByLabel("Kode pedoman", { exact: true }).fill(tag);
  await form
    .getByLabel("Judul pedoman", { exact: true })
    .fill("Hemoglobin " + tag);
  await form
    .getByLabel("Sumber / nomor SOP", { exact: true })
    .fill("Dokumen DEMO untuk uji perangkat lunak");
  await form
    .getByLabel("Isi pedoman", { exact: true })
    .fill(
      "Hemoglobin DEMO: petugas mencocokkan satuan dan angka dengan hasil asli. Pedoman sintetis untuk pengujian aplikasi, bukan panduan klinis.",
    );
  await form.getByRole("button", { name: "Simpan draf pedoman" }).click();
  await expect(form).not.toBeVisible();
  await page.getByLabel("Cari pedoman AI").fill(tag);
  await page.getByRole("button", { name: "Tinjau dan setujui" }).click();
  const review = page.getByRole("dialog", { name: "Tinjau pedoman AI" });
  await review.getByRole("checkbox").check();
  await review
    .getByRole("button", { name: "Setujui pedoman", exact: true })
    .click();
  await expect(review).not.toBeVisible();
  await expect(page.locator("table tbody")).toContainText("Disetujui");
  const definitionResponse = await page.request.post("/api/catalog/tests", {
    headers,
    data: {
      code: tag,
      name: "Hemoglobin " + tag,
      categoryId: category.id,
      allowedSpecimens: [],
      parameters: [
        {
          key: "hb",
          name: "Hemoglobin DEMO",
          type: "number",
          unit: "DEMO",
          method: "",
          reference: { kind: "numeric", low: 10, high: 15 },
        },
      ],
    },
  });
  expect(definitionResponse.status()).toBe(201);
  const definition = await definitionResponse.json();
  const patientResponse = await page.request.post("/api/patients", {
    headers,
    data: { name: tag, birthDate: "1990-01-01", sex: "female" },
  });
  expect(patientResponse.status()).toBe(201);
  const patient = (await patientResponse.json()).patient;
  const recordResponse = await page.request.post("/api/records", {
    headers,
    data: {
      patientId: patient.id,
      assignedToId: me.user.id,
      examinedAt: new Date().toISOString(),
      referral: { type: "self" },
      testIds: [definition.id],
    },
  });
  expect(recordResponse.status()).toBe(201);
  let record = await recordResponse.json();
  record = await (await page.request.get("/api/records/" + record.id)).json();
  const result = await page.request.patch(
    "/api/records/" + record.id + "/results/" + record.results[0].id,
    {
      headers,
      data: {
        revision: record.revision,
        source: "internal",
        performerId: me.user.organizationId,
        values: [{ key: "hb", state: "available", number: 12 }],
      },
    },
  );
  expect(result.status()).toBe(200);
  await page
    .locator(".sidebar nav")
    .getByRole("button", { name: "Pencatatan Pemeriksaan", exact: true })
    .click();
  await page.getByLabel("Cari pemeriksaan").fill(tag);
  await page.getByRole("button", { name: "Buka", exact: true }).click();
  const assistant = page.locator("#record-ai");
  await expect(
    assistant.getByRole("heading", { name: "Asisten Ringkasan Hasil" }),
  ).toBeVisible();
  await assistant.getByText("Pedoman lokal relevan", { exact: false }).click();
  await expect(assistant).toContainText(
    "Dokumen DEMO untuk uji perangkat lunak",
  );
  await assistant
    .getByRole("button", { name: "Buat ringkasan terstruktur", exact: true })
    .click();
  const text = assistant.getByLabel("Draf ringkasan hasil");
  await expect(text).toBeVisible();
  await expect(text).toHaveValue(/= 12 DEMO/);
  const save = assistant.getByRole("button", {
    name: "Simpan sebagai interpretasi",
    exact: true,
  });
  await expect(save).toBeDisabled();
  await text.fill(
    (await text.inputValue()) + "\nDEMO: telah dicocokkan oleh penilai.",
  );
  await assistant.getByRole("checkbox").check();
  await mkdir("artifacts/local-ai", { recursive: true });
  await assistant.screenshot({
    path: "artifacts/local-ai/assistant-1440.png",
    style: ".sticky-identity,.toast{visibility:hidden!important}",
  });
  const accessibility = await new AxeBuilder({ page })
    .include("#record-ai")
    .analyze();
  expect(accessibility.violations).toEqual([]);
  await save.click();
  await expect(page.locator(".clinical-note")).toContainText(
    "DEMO: telah dicocokkan oleh penilai.",
  );
  await expect(page.locator(".clinical-note")).toContainText(
    "Ringkasan aturan lokal, ditinjau penulis",
  );
  await expect(page.locator(".clinical-note")).toContainText("Sumber pedoman:");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() =>
      page
        .locator(".sidebar")
        .evaluate((el) => el.getBoundingClientRect().right),
    )
    .toBeLessThanOrEqual(1);
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      ),
    )
    .toBe(false);
  const mobileAxe = await new AxeBuilder({ page })
    .include("#record-ai")
    .analyze();
  expect(mobileAxe.violations).toEqual([]);
  await expect(
    assistant.getByRole("button", {
      name: "Buat ringkasan terstruktur",
      exact: true,
    }),
  ).toBeVisible();
  await assistant.screenshot({
    path: "artifacts/local-ai/assistant-390.png",
    style: ".sticky-identity,.toast{visibility:hidden!important}",
  });
  expect(errors).toEqual([]);
  await page.getByRole("button", { name: "Keluar", exact: true }).click();
});
