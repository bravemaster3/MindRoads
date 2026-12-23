import { defineConfig } from "@playwright/test";

const channel = process.env["PW_CHANNEL"];
export default defineConfig({
  testDir: "tests",
  fullyParallel: true,
  workers: 2,
  timeout: 45_000,
  outputDir: "test-results",
  use: { baseURL: "http://localhost:4173", ...(channel ? { channel } : {}) },
  webServer: {
    command:
      "node node_modules/vite/bin/vite.js preview --outDir ../../.cache/preview --port 4173 --strictPort",
    cwd: "apps/desktop",
    url: "http://localhost:4173",
    reuseExistingServer: !process.env["CI"],
  },
});
