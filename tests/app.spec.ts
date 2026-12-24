import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { examples } from "../apps/desktop/src/examples/index.ts";

const shots = process.env["SHOTS"];
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const check = async (page: Page, name: string) => {
  expect(await overflow(page), `${name} scrolls sideways`).toBeLessThanOrEqual(0);
  if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations.map((v) => `${v.id} ${v.nodes[0]?.html.slice(0, 200)}`)).toEqual([]);
};

for (const [slug, make] of Object.entries(examples))
  for (const theme of ["light", "dark"] as const)
    for (const width of [360, 768, 1440])
      test(`${slug}, ${theme}, ${width} px`, async ({ page }) => {
        const problems: string[] = [];
        page.on("pageerror", (e) => problems.push(e.message));
        page.on("request", (r) => {
          if (!/^(http:\/\/localhost:4173|data:|blob:)/.test(r.url())) problems.push(r.url());
        });
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
        const { roadmap, steps } = await make();
        const road = `/?lang=en&all#/road/${roadmap.id}`;
        await page.goto(road);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(roadmap.title);
        await expect(page.locator(".mr-skill-step")).toHaveCount(Object.keys(steps).length);
        await check(page, `${slug}-road-${theme}-${width}`);
        for (const [i, step] of Object.values(steps).entries()) {
          await page.goto(`${road}/${step.id}`);
          await expect(page.getByRole("heading", { level: 1 })).toHaveText(step.title);
          const drawings = await page.locator("[data-visual-id]").count();
          const reader = page.locator(".mr-reader");
          await expect(reader).toHaveAttribute("data-drawn", String(drawings), { timeout: 20_000 });
          await expect(reader).toHaveAttribute("data-failed", "[]");
          await check(page, `${slug}-step${i + 1}-${theme}-${width}`);
        }
        expect(problems).toEqual([]);
      });

test("home, first visit and dark", async ({ page }) => {
  for (const width of [360, 768, 1440])
    for (const theme of ["light", "dark"] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await page.goto("/?lang=en#/");
      await expect(page.locator(".mr-card")).toHaveCount(4);
      await check(page, `home-${theme}-${width}`);
    }
});

test("a learner works through a step with the keyboard, and comes back later", async ({ page }) => {
  await page.goto("/?lang=en#/");
  await page.getByRole("link", { name: /^Start here/ }).press("Enter");
  await expect(page.locator(".mr-block")).toHaveCount(1);
  const more = page.getByRole("button", { name: "Continue" });
  await more.press("Enter");
  await expect(page.locator(".mr-block").nth(1)).toBeFocused();
  await page.reload();
  await expect(page.locator(".mr-block")).toHaveCount(2);
  while (await more.count()) await more.press("Enter");
  await page.getByRole("button", { name: "Finish this step" }).press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("One more station filled");
  await check(page, "finished");
  await page.goto("/?lang=en#/");
  await expect(page.getByText("1 of 11 steps finished")).toBeVisible();
  await expect(page.getByRole("link", { name: /^Continue/ })).toBeVisible();
});

test("every place on the map opens, and a known step fills in", async ({ page }) => {
  const { roadmap } = await examples.electronics();
  await page.goto(`/?lang=en#/road/${roadmap.id}`);
  const step = page.getByRole("button", { name: /^From volts to numbers/ });
  await step.press("Enter");
  const sheet = page.getByRole("dialog", { name: "From volts to numbers" });
  await expect(sheet).toBeVisible();
  await check(page, "sheet");
  // From one step to the step it needs, without leaving the panel.
  await sheet.getByRole("button", { name: "The voltage divider" }).click();
  await expect(page.getByRole("dialog", { name: "The voltage divider" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByRole("button", { name: "Resolution" }).click();
  await expect(sheet.getByText("10 bits give 1024 steps")).toBeVisible();
  await expect(sheet.getByText("How often it looks")).toBeHidden();
  await sheet.getByRole("button", { name: "I know this already" }).click();
  await page.keyboard.press("Escape");
  await expect(step).toHaveAttribute("data-state", "done");
});

test("drawings open: boxes, branches and arrows", async ({ page }) => {
  const { roadmap, steps } = await examples.electronics();
  const id = (title: string) => Object.values(steps).find((s) => s.title === title)!.id;
  await page.goto(`/?lang=en&all#/road/${roadmap.id}/${id("A lamp that knows the evening")}`);
  await page.getByRole("button", { name: "Two limits" }).press("Enter");
  await expect(page.getByText("Wide enough that the lamp does not see itself.")).toBeVisible();
  await page.locator(".mr-node-panel").getByRole("button", { name: "Dimmer" }).click();
  await expect(page.getByText("Fades in over a few seconds")).toBeVisible();
  await check(page, "drawing-open");
  await page.goto(`/?lang=en&all#/road/${roadmap.id}/${id("From volts to numbers")}`);
  await page.getByRole("button", { name: "More bits" }).press("Enter");
  await expect(page.getByText("It does not remove noise.")).toBeVisible();
});

test("answers are checked, and hints open one after the other", async ({ page }) => {
  const { roadmap, steps } = await examples.bread();
  const step = Object.values(steps).find((s) => s.title === "One rule for every recipe")!;
  await page.goto(`/?lang=en&all#/road/${roadmap.id}/${step.id}`);
  const answer = page.getByLabel("Your answer");
  await answer.fill("500");
  await page.getByRole("button", { name: "Check" }).click();
  await expect(page.getByText("Not yet.")).toBeVisible();
  await expect(page.getByText("Hint 2 of 3")).toBeHidden();
  await page.getByText("Hint 1 of 3").click();
  await expect(page.getByText("Hint 2 of 3")).toBeVisible();
  await answer.fill("520");
  await answer.press("Enter");
  await expect(page.getByText("That is right.")).toBeVisible();
});

test("a saved file opens again, and a bad one is refused", async ({ page }) => {
  await page.goto("/?lang=en#/");
  await page.getByRole("link", { name: "How to stay in orbit" }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Save as a file" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("How-to-stay-in-orbit.mindroad");
  const path = await download.path();
  await page.goto("/?lang=en#/");
  const input = page.locator("input[type=file]");
  await input.setInputFiles({
    name: "bad.mindroad",
    mimeType: "application/zip",
    buffer: Buffer.from("<script>alert(1)</script>"),
  });
  await expect(page.getByRole("alert")).toContainText("This is not a roadmap file");
  await input.setInputFiles(path);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("How to stay in orbit");
  await page.goto("/?lang=en#/");
  await expect(page.locator(".mr-card")).toHaveCount(4);
});

test("right to left and French", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const { roadmap, steps } = await examples.orbits();
  for (const hash of [
    "#/",
    `#/road/${roadmap.id}`,
    `#/road/${roadmap.id}/${Object.keys(steps)[2]}`,
  ]) {
    await page.goto(`/?lang=fr&dir=rtl&all${hash}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await overflow(page), hash).toBeLessThanOrEqual(0);
  }
});
