/**
 * Phase 0 experiment (a): drives the real, built desktop app through its web view.
 * Windows only, because it uses the WebView2 debugging port.
 *
 *   node evals/desktop/drive.mjs <app.exe> screens [screenshot folder]
 *   node evals/desktop/drive.mjs <app.exe> learn
 *   node evals/desktop/drive.mjs <app.exe> writer <model.gguf>
 *   node evals/desktop/drive.mjs <app.exe> make <model name without .gguf>
 *   node evals/desktop/drive.mjs <app.exe> video <YouTube id>
 *   node evals/desktop/drive.mjs <app.exe> get <model id> <file of that model>
 *   node evals/desktop/drive.mjs <app.exe> job <minutes>
 *
 * "make" plans a real roadmap, kills the app while it writes, opens it again and goes on.
 *
 * "get" starts without any model program, with a download that stopped 200 MB before its end. The
 * app has to finish it, check the whole file and try the model.
 *
 * Set MINDROADS_RUNTIME_DIR to a folder with llama/ and models/ for the writer.
 */
import { chromium } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  truncateSync,
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

const [exe, mode, argument] = process.argv.slice(2);
const port = await new Promise((resolve) => {
  const s = createServer().listen(0, "127.0.0.1", () => {
    const { port: free } = s.address();
    s.close(() => resolve(free));
  });
});
const launched = performance.now();
const folder = () => mkdtempSync(join(tmpdir(), "mindroads-"));
// Its own database, so that a learner's roadmaps are never touched.
const env = {
  ...process.env,
  MINDROADS_DATA_DIR: folder(),
  WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
};
if (mode === "get") {
  const runtime = folder();
  mkdirSync(join(runtime, "models"));
  const part = join(runtime, "models", `${basename(process.argv[5])}.part`);
  copyFileSync(process.argv[5], part);
  truncateSync(part, statSync(part).size - 200e6);
  env.MINDROADS_RUNTIME_DIR = runtime;
}
// A web view that was just killed may still hold its folder, so each start gets a new one.
const start = () =>
  spawn(exe, { stdio: "ignore", env: { ...env, WEBVIEW2_USER_DATA_FOLDER: folder() } });
const connect = async () => {
  const from = performance.now();
  for (;;) {
    if (performance.now() - from > 60_000) throw new Error("the app did not open in a minute");
    try {
      return await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { timeout: 3000 });
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
};
let app = start();
const report = { mode };
try {
  let browser = await connect();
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
    await page.locator(".mr-card").first().waitFor();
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
  } else if (mode === "make") {
    const seconds = () => Math.round((performance.now() - launched) / 1000);
    const slow = { timeout: 15 * 60_000 };
    await page.goto(`${base}/?lang=en#/new/${encodeURIComponent("Sensors and electronics")}`);
    await page.getByRole("radio", { name: /^A first look/ }).check();
    await page.getByLabel("Model that writes it").selectOption(`${argument}.gguf`);
    await page.getByRole("button", { name: "Plan my roadmap" }).click();
    const approve = page.getByRole("button", { name: /^Write these/ });
    await approve.or(page.getByRole("alert")).first().waitFor(slow);
    report.planned = { seconds: seconds(), title: await page.locator("h1").textContent() };
    report.plan = await page.locator(".mr-skill-step strong").allTextContents();
    await approve.click();
    await page.getByText(/^Writing: /).waitFor(slow);
    await new Promise((r) => setTimeout(r, 10_000));
    app.kill();
    await browser.close().catch(() => {});
    await new Promise((r) => setTimeout(r, 3000));
    app = start();
    browser = await connect();
    const again = browser.contexts()[0].pages()[0];
    await again.goto(`${base}/?lang=en#/`);
    await again.locator(".mr-card h3 a").first().click();
    await again.getByText("Paused. Everything so far is saved.").waitFor();
    const kept = await again.locator(".mr-skill-step strong").allTextContents();
    report.planKept = kept.join() === report.plan.join();
    await again.getByRole("button", { name: "Go on" }).click();
    await again.getByRole("link", { name: /^Start: / }).waitFor(slow);
    report.firstStepReady = seconds();
    await again.getByRole("link", { name: /^Start: / }).click();
    await again.locator(".mr-block").first().waitFor();
    report.firstStep = await again.locator("h1").textContent();
    await again.goBack();
    await again.getByRole("button", { name: "Pause" }).click();
    await again.getByText("Paused. Everything so far is saved.").waitFor();
  } else if (mode === "video") {
    // The same frame as VideoCard makes, under the rules of the real app. The player says itself
    // whether it plays: state 1 is playing, and an error has a number.
    report.player = await page.evaluate(async (id) => {
      const host = "https://www.youtube-nocookie.com";
      const heard = [];
      const frame = document.createElement("iframe");
      frame.src = `${host}/embed/${id}?autoplay=1&mute=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`;
      frame.allow = "autoplay; encrypted-media";
      frame.referrerPolicy = "strict-origin-when-cross-origin";
      window.addEventListener("message", (e) => {
        if (e.origin !== host) return;
        const { event, info } = JSON.parse(e.data);
        const state = event === "onError" ? `error ${info}` : info?.playerState;
        if (state !== undefined && heard.at(-1) !== state) heard.push(state);
      });
      frame.onload = () =>
        frame.contentWindow.postMessage(
          JSON.stringify({ event: "listening", id: 1, channel: "widget" }),
          host,
        );
      document.body.prepend(frame);
      await new Promise((r) => setTimeout(r, 12_000));
      return { origin: location.origin, heard };
    }, argument);
    if (process.argv[5]) await page.screenshot({ path: process.argv[5] });
  } else if (mode === "get") {
    await page.goto(`${new URL(page.url()).origin}/?lang=en#/models`);
    await page.getByText("Suggested for this computer").waitFor();
    report.computer = await page.locator(".mr-facts").innerText();
    report.suggested = await page.locator(".mr-suggest").innerText();
    const { models } = JSON.parse(readFileSync("apps/desktop/src/models.json", "utf8"));
    const { name } = models.find((m) => m.id === argument);
    const row = page.locator(".mr-models li").filter({ has: page.getByRole("heading", { name }) });
    await row.getByRole("button", { name: /^Get / }).click();
    await page.getByRole("progressbar").waitFor();
    // The first number comes from the core a moment after the click.
    const from = performance.now();
    const line = page.locator(".mr-getting p").nth(1);
    await line.filter({ hasNotText: /^0 GB/ }).waitFor();
    report.goesOnFrom = `${await line.innerText()} after ${Math.round(performance.now() - from)} ms`;
    await row.getByText("Measured here:").waitFor({ timeout: 300_000 });
    report.measured = await row.innerText();
    report.files = readdirSync(env.MINDROADS_RUNTIME_DIR, { recursive: true }).filter((f) =>
      /gguf|part$|llama-server\.|unpack|program$/.test(f),
    );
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
  } else throw new Error("mode must be screens, learn, writer, make, video, get or job");
  report.problems = problems;
} catch (error) {
  report.failed = String(error);
  process.exitCode = 1;
} finally {
  app.kill();
  // Gigabytes. Windows lets go of the files a moment after the app has ended.
  if (mode === "get")
    rmSync(env.MINDROADS_RUNTIME_DIR, { recursive: true, maxRetries: 20, retryDelay: 500 });
}
console.log(JSON.stringify(report, null, 2));
process.exit();
