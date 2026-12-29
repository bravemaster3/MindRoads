import { rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";

/** The hub as it runs on a server, with a small database that is new each time. */
const channel = process.env["PW_CHANNEL"];
const folder = fileURLToPath(new URL(".cache/hub-test", import.meta.url));
// Only the first process does this. The workers read this file too, while the hub is running.
if (!process.env["TEST_WORKER_INDEX"]) rmSync(folder, { recursive: true, force: true });
export default defineConfig({
  testDir: "tests/hub",
  workers: process.env["CI"] ? 2 : 4,
  fullyParallel: true,
  timeout: 45_000,
  outputDir: "test-results/hub",
  use: { baseURL: "http://localhost:4181", locale: "en-US", ...(channel ? { channel } : {}) },
  webServer: {
    command: "node --import tsx src/server/local.ts",
    cwd: fileURLToPath(new URL("apps/hub", import.meta.url)),
    env: { PORT: "4181", HUB_FOLDER: folder },
    url: "http://localhost:4181/readyz",
    stdout: "pipe",
  },
});
