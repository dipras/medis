import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdir } from "node:fs/promises";

test.use({ timezoneId: "Asia/Jakarta" });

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

test("Periode tanggal memakai hari kalender, rentang khusus diterapkan sekaligus dan tanggal terbalik ditahan", async ({
  page,
}) => {
  // Midnight in Jakarta is still the preceding UTC day; March also crosses February.
  await page.clock.setFixedTime(new Date("2026-03-01T00:30:00+07:00"));
  await login(page);
  await page
    .locator("nav")
    .getByRole("button", { name: "Pencatatan Pemeriksaan", exact: true })
    .click();
  const filter = page.getByRole("region", {
    name: "Tanggal pemeriksaan",
    exact: true,
  });
  const period = filter.getByLabel("Periode", { exact: true });
  await expect(period).toHaveValue("all");
  await expect(filter.getByRole("status")).toHaveText(
    "Menampilkan semua tanggal",
  );
  for (const [key, from, to] of [
    ["today", "2026-03-01", "2026-03-01"],
    ["yesterday", "2026-02-28", "2026-02-28"],
    ["week", "2026-02-23", "2026-03-01"],
    ["month", "2026-01-31", "2026-03-01"],
    ["this-month", "2026-03-01", "2026-03-01"],
  ]) {
    const response = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/records/search") &&
        response.request().postDataJSON().from === from &&
        response.request().postDataJSON().to === to,
    );
    await period.selectOption(key);
    expect((await response).ok()).toBeTruthy();
    await expect(period).toHaveValue(key);
  }
  await page.clock.setFixedTime(new Date("2024-03-01T00:30:00+07:00"));
  const leapDay = page.waitForRequest(
    (request) =>
      request.url().endsWith("/api/records/search") &&
      request.postDataJSON().from === "2024-02-29",
  );
  await period.selectOption("yesterday");
  expect((await leapDay).postDataJSON().to).toBe("2024-02-29");
  await period.selectOption("custom");
  const from = filter.getByLabel("Pemeriksaan dari tanggal", { exact: true });
  const to = filter.getByLabel("Pemeriksaan sampai tanggal", { exact: true });
  const apply = filter.getByRole("button", {
    name: "Terapkan tanggal",
    exact: true,
  });
  const requests: Record<string, unknown>[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/records/search"))
      requests.push(request.postDataJSON());
  });
  await from.fill("2024-03-10");
  await to.fill("2024-03-01");
  await expect(filter.getByRole("alert")).toHaveText(
    "Tanggal akhir harus sama atau setelah tanggal awal.",
  );
  await expect(apply).toBeDisabled();
  await expect(filter.getByRole("status")).toHaveText("29 Feb 2024");
  expect(requests).toHaveLength(0);
  await to.fill("2024-03-20");
  await expect(apply).toBeEnabled();
  expect(requests).toHaveLength(0);
  const applied = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/records/search") &&
      response.request().postDataJSON().from === "2024-03-10",
  );
  await apply.click();
  const body = (await applied).request().postDataJSON();
  expect(body).toMatchObject({ from: "2024-03-10", to: "2024-03-20", page: 1 });
  await expect(filter.getByRole("status")).toHaveText(
    "10 Mar 2024 – 20 Mar 2024",
  );
  await expect(apply).toBeDisabled();
  // Open-ended ranges retain the backend's existing meaning.
  await to.fill("");
  const openEnded = page.waitForRequest(
    (request) =>
      request.url().endsWith("/api/records/search") &&
      request.postDataJSON().from === "2024-03-10" &&
      !request.postDataJSON().to,
  );
  await apply.click();
  await openEnded;
  await expect(filter.getByRole("status")).toHaveText("Sejak 10 Mar 2024");
  const cleared = page.waitForRequest(
    (request) =>
      request.url().endsWith("/api/records/search") &&
      !request.postDataJSON().from &&
      !request.postDataJSON().to,
  );
  await filter.getByRole("button", { name: "Hapus tanggal" }).click();
  expect((await cleared).postDataJSON().page).toBe(1);
  await expect(period).toHaveValue("all");
  await expect(from).toHaveCount(0);
});

test("Filter tanggal konsisten pada daftar kerja, riwayat dan audit serta dapat digunakan di ponsel", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await login(page);
  await page
    .locator("nav")
    .getByRole("button", { name: "Pencatatan Pemeriksaan", exact: true })
    .click();
  await page.getByLabel("Tampilkan", { exact: true }).selectOption("specimens");
  const filter = page.getByRole("region", {
    name: "Tanggal pemeriksaan",
    exact: true,
  });
  const worklist = page.waitForResponse(
    (response) =>
      response.url().includes("/api/worklists/specimens/search") &&
      !!response.request().postDataJSON().from,
  );
  await filter.getByLabel("Periode").selectOption("week");
  expect((await worklist).ok()).toBeTruthy();
  const patients = await (
    await page.request.post("/api/patients/search", {
      headers: {
        "X-CSRF-Token": (await (await page.request.get("/api/auth/me")).json())
          .csrf,
        Origin: "http://localhost:5173",
      },
      data: { page: 1, limit: 1 },
    })
  ).json();
  expect(patients.items.length).toBeGreaterThan(0);
  await page
    .locator("nav")
    .getByRole("button", { name: "Pasien", exact: true })
    .click();
  await page
    .getByLabel("Cari pasien", { exact: true })
    .fill(patients.items[0].name);
  await page
    .getByRole("button", { name: "Riwayat", exact: true })
    .first()
    .click();
  await filter.getByLabel("Periode").selectOption("custom");
  await filter.getByLabel("Dari tanggal", { exact: true }).fill("2026-01-01");
  const history = page.waitForResponse(
    (response) =>
      response.url().includes("/api/history/") &&
      new URL(response.url()).searchParams.get("from") === "2026-01-01",
  );
  await filter.getByRole("button", { name: "Terapkan tanggal" }).click();
  expect((await history).ok()).toBeTruthy();
  await page
    .locator("nav")
    .getByRole("button", { name: "Pengguna dan Pengaturan", exact: true })
    .click();
  await page.getByLabel("Tampilkan", { exact: true }).selectOption("audit");
  const auditFilter = page.getByRole("region", {
    name: "Tanggal aktivitas audit",
  });
  const audit = page.waitForResponse(
    (response) =>
      response.url().includes("/api/audit?") &&
      !!new URL(response.url()).searchParams.get("from"),
  );
  await auditFilter.getByLabel("Periode").selectOption("today");
  expect((await audit).ok()).toBeTruthy();
  await auditFilter.getByRole("button", { name: "Hapus tanggal" }).click();
  await page
    .locator("nav")
    .getByRole("button", { name: "Pencatatan Pemeriksaan", exact: true })
    .click();
  await filter.getByLabel("Periode").selectOption("custom");
  await filter.getByLabel("Pemeriksaan dari tanggal").fill("2026-01-01");
  await filter.getByLabel("Pemeriksaan sampai tanggal").fill("2026-11-27");
  await filter.getByRole("button", { name: "Terapkan tanggal" }).click();
  await mkdir("artifacts/date-filter", { recursive: true });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await expect(
      filter.getByRole("button", { name: "Terapkan tanggal" }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    const axe = await new AxeBuilder({ page })
      .include(".date-range-filter")
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(axe.violations).toEqual([]);
    await page.screenshot({
      path: `artifacts/date-filter/filter-${width}.png`,
      fullPage: true,
    });
  }
  await filter.getByRole("button", { name: "Hapus tanggal" }).click();
  await filter.getByLabel("Periode").focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(filter.getByRole("status")).not.toHaveText(
    "Menampilkan semua tanggal",
  );
  expect(errors).toEqual([]);
});
