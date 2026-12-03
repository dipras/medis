import { defineConfig } from "@playwright/test";
import dotenv from "dotenv";
dotenv.config({ path: ".env.test", override: true });
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.ts",
  timeout: 120000,
  expect: { timeout: 15000 },
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://localhost:5173",
    channel: "chrome",
    headless: true,
    actionTimeout: 15000,
    viewport: { width: 1440, height: 1000 },
    screenshot: "only-on-failure",
    trace: "off",
  },
  webServer: [
    {
      command: "node --env-file=.env.test apps/api/dist/src/main.js",
      env: {
        OPERATIONS_DIR: "private/ui-test-ops",
        CLAMAV_HOST: "127.0.0.1",
        CLAMAV_PORT: "3310",
        PORT: "3001",
      },
      url: "http://127.0.0.1:3001/api/docs-json",
      reuseExistingServer: false,
      timeout: 60000,
    },
    {
      command:
        "node node_modules/vite/bin/vite.js --config apps/web/vite.config.mts",
      env: { API_PROXY_TARGET: "http://127.0.0.1:3001" },
      url: "http://localhost:5173",
      reuseExistingServer: false,
      timeout: 60000,
    },
  ],
});
