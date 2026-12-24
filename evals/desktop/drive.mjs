/**
 * Phase 0 experiment (a): drives the real, built desktop app through its web view.
 * Windows only, because it uses the WebView2 debugging port.
 *
 *   node evals/desktop/drive.mjs <app.exe> screens [screenshot folder]
 *   node evals/desktop/drive.mjs <app.exe> learn
 *   node evals/desktop/drive.mjs <app.exe> writer <model.gguf>
 *   node evals/desktop/drive.mjs <app.exe> job <minutes>
 *
 * Set MINDROADS_RUNTIME_DIR to a folder with llama/ and models/ for the writer.
 */
import { chromium } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [exe, mode, argument] = process.argv.slice(2);
const port = await new Promise((resolve) => {
  const s = createServer().listen(0, "127.0.0.1", () => {
    const { port: free } = s.address();
    s.close(() => resolve(free));
  });
});
const launched = performance.now();
const app = spawn(exe, {
  stdio: "ignore",
  env: {
    ...process.env,
    WEBVIEW2_USER_DATA_FOLDER: mkdtempSync(join(tmpdir(), "mindroads-view-")),
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
  },
});
const report = { mode };
try {
  let browser;
  while (!browser) {
    if (performance.now() - launched > 60_000) throw new Error("the app did not open in a minute");
    browser = await chromium
      .connectOverCDP(`http://127.0.0.1:${port}`, { timeout: 3000 })
      .catch(() => new Promise((r) => setTimeout(r, 100)));
  }
  const page =
    browser.contexts()[0].pages()[0] ?? (await browser.contexts()[0].waitForEvent("page"));
  await page.getByRole("heading", { level: 1 }).waitFor();
  report.startMs = Math.round(performance.now() - launched);
  const problems = [];
  page.on("console", (m) => m.type() === "error" && problems.push(m.text().slice(0, 300)));
  page.on("pageerror", (e) => problems.push(e.message.slice(0, 300)));
  const base = new URL(page.url()).origin;
  const open = (hash, query = "") => page.goto(`${base}/?lang=en&at=${hash}${query}#${hash}`);

  if (mode === "screens") {
    await page.setViewportSize({ width: 1280, height: 850 });
    await open("map");
    await page.getByTestId("map-time").filter({ hasText: "Drawn in" }).waitFor();
    report.map = await page.getByTestId("map-time").textContent();
    if (argument) await page.screenshot({ path: join(argument, "app-map.png") });
    await open("visuals");
    await page
      .waitForFunction(
        () =>
          /^(\d+) of \1 /.test(document.querySelector("[data-testid=visuals-ready]")?.textContent),
        undefined,
        { timeout: 30_000 },
      )
      .catch(() => {});
    report.visuals = await page.getByTestId("visuals-ready").textContent();
    report.visualErrors = await page.getByTestId("visuals-errors").textContent();
    if (argument)
      await page.screenshot({ path: join(argument, "app-visuals.png"), fullPage: true });
    const started = performance.now();
    await page.getByRole("button", { name: "Play" }).click();
    await page.getByRole("button", { name: "Stop" }).waitFor();
    await page.getByRole("button", { name: "Play" }).waitFor({ timeout: 15_000 });
    report.tuneMs = Math.round(performance.now() - started);
    report.tuneError = await page.locator("[role=alert]").allTextContents();
    report.evalBlocked = await page.evaluate(() => {
      const script = document.createElement("script");
      script.textContent = "window.injected = true";
      document.head.append(script);
      return window.injected === undefined;
    });
    report.outsideBlocked = await page.evaluate(() =>
      fetch("https://example.org/").then(
        () => false,
        () => true,
      ),
    );
  } else if (mode === "learn") {
    // The learner's screens, in the web view of the system: every example, every step.
    await page.goto(`${base}/?lang=en&all#/`);
    const roads = await page.locator(".mr-card h3 a").evaluateAll((all) => all.map((a) => a.hash));
    report.roadmaps = roads.length;
    report.steps = [];
    for (const road of roads) {
      await page.goto(`${base}/?lang=en&all${road}`);
      await page.locator(".mr-skill-step").first().waitFor();
      const steps = await page
        .locator(".mr-skill-step")
        .evaluateAll((all, road) => all.map((b) => `${road}/${b.dataset.step}`), road);
      for (const step of steps) {
        await page.goto(`${base}/?lang=en&all${step}`);
        const wanted = await page.locator("[data-visual-id]").count();
        await page.locator(`.mr-reader[data-drawn="${wanted}"]`).waitFor({ timeout: 30_000 });
        report.steps.push(`${await page.locator("h1").textContent()}: ${wanted} drawings`);
      }
      await page.goto(`${base}/?lang=en&all${road}`);
    }
    const save = page.waitForEvent("download", { timeout: 10_000 }).then(
      (d) => d.suggestedFilename(),
      () => "no download started",
    );
    await page.getByRole("button", { name: "Save as a file" }).click();
    report.save = await save;
  } else if (mode === "writer") {
    await open("writer");
    await page.getByLabel("Model").selectOption(argument);
    await page.getByRole("button", { name: "Write the step" }).click();
    const result = page.locator("[data-testid=writer-record], [role=alert]").first();
    await result.waitFor({ timeout: 25 * 60_000 });
    report.notice = await page.locator(".mr-notice").first().textContent();
    const record = page.getByTestId("writer-record");
    if (await record.count()) report.record = JSON.parse(await record.textContent());
    await page.getByRole("button", { name: "Stop the model" }).click();
  } else if (mode === "job") {
    const minutes = Number(argument);
    await open("job", `&minutes=${minutes}`);
    await page.getByRole("button", { name: /minute job/ }).click();
    await page.getByTestId("job").waitFor();
    execFileSync("powershell", [
      "-NoProfile",
      "-Command",
      `Add-Type -Name W -Namespace N -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr h, int c); [DllImport("user32.dll")] public static extern bool IsIconic(System.IntPtr h);'; $h=(Get-Process -Id ${app.pid}).MainWindowHandle; [N.W]::ShowWindow($h, 6) | Out-Null; if (-not [N.W]::IsIconic($h)) { exit 1 }`,
    ]);
    report.minimised = true;
    // Playwright makes a page believe it is visible, so it must not be attached while we wait.
    await browser.close();
    await new Promise((r) => setTimeout(r, minutes * 60_000 + 5_000));
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    const after = browser.contexts()[0].pages()[0];
    report.job = JSON.parse(await after.getByTestId("job").getAttribute("data-run"));
    report.finished = report.job.done === minutes * 60;
  } else throw new Error("mode must be screens, learn, writer or job");
  report.problems = problems;
} catch (error) {
  report.failed = String(error);
  process.exitCode = 1;
} finally {
  app.kill();
}
console.log(JSON.stringify(report, null, 2));
process.exit();
