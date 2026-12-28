import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { examples } from "../apps/desktop/src/examples/index.ts";

/** What a learner has after a lesson: help in the right order, and questions that come back. */
const shots = process.env["SHOTS"];
const check = async (page: Page, name: string) => {
  for (const width of [360, 768, 1440])
    for (const colorScheme of ["light", "dark"] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      const extra = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(extra, `${name} scrolls sideways at ${width}`).toBeLessThanOrEqual(0);
      if (shots)
        await page.screenshot({
          path: `${shots}/${name}-${colorScheme}-${width}.png`,
          fullPage: true,
        });
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(violations.map((v) => `${v.id} ${v.nodes[0]?.html.slice(0, 200)}`)).toEqual([]);
    }
};
const day = (n: number) => new Date(2027, 0, n, 10);
const lesson = async (make: (typeof examples)[keyof typeof examples], title: string) => {
  const { roadmap, steps } = await make();
  const step = Object.values(steps).find((s) => s.title === title)!;
  const at = step.blocks
    .filter((b) => ["predict", "practice", "explain_back", "project"].includes(b.type))
    .findIndex((b) => b.type === "practice" && b.exercise.kind === "numeric");
  return { roadmap, step, at, path: `/?lang=en#/road/${roadmap.id}/${step.id}` };
};
const skip = async (page: Page, times: number) => {
  for (let i = 0; i < times; i += 1)
    await page.getByRole("button", { name: "Skip this question" }).click();
};

test("hints come one by one, and the answer after a try and all hints", async ({ page }) => {
  const { at, path } = await lesson(examples.bread, "One rule for every recipe");
  await page.goto(path);
  await check(page, "help-style");
  await page.getByRole("button", { name: "Start the test" }).click();
  await skip(page, at);
  const answer = page.getByText("Show the answer");
  await expect(answer).toHaveCount(0);
  await expect(page.getByText("Hint 2 of 3")).toHaveCount(0);
  await page.getByText("Hint 1 of 3").click();
  await page.getByText("Hint 2 of 3").click();
  await page.getByText("Hint 3 of 3").click();
  // All hints, but no try.
  await expect(page.getByText("The answer opens after a try and all hints.")).toBeVisible();
  await page.getByRole("button", { name: "Fairly sure" }).click();
  await check(page, "question-coach");
  await page.getByLabel("Your answer").fill("1");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(answer).toBeVisible();
  await expect(page.getByRole("button", { name: "Fairly sure" })).toHaveCount(0);

  // Another style, chosen where the test begins, and remembered.
  await page.getByRole("button", { name: "Look at the lesson" }).click();
  await page.getByRole("button", { name: "Just show me" }).click();
  await expect(page.getByText("People tend to remember less this way")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Start the test" }).click();
  await skip(page, at);
  await expect(answer).toBeVisible();
});

test("questions come back the next day, and a missed one the day after", async ({ page }) => {
  // One question with a number, and one with options.
  const { at, path, step } = await lesson(examples.electronics, "The voltage divider");
  await page.clock.setFixedTime(day(1));
  await page.goto("/?lang=en#/");
  await expect(page.getByRole("heading", { name: "Today's review" })).toHaveCount(0);
  await page.goto(path);
  await page.getByRole("button", { name: "Start the test" }).click();
  await skip(page, at);
  const e = step.blocks.flatMap((b) =>
    b.type === "practice" && b.exercise.kind === "numeric" ? [b.exercise] : [],
  )[0]!;
  await page.getByLabel("Your answer").fill(String(e.answer.value));
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await page.getByRole("button", { name: /^(Next question|See the result)$/ }).click();
  const more = page.getByRole("button", { name: "Skip this question" });
  while (await more.count()) await more.click();
  await page.getByRole("button", { name: "Finish this step" }).click();
  await page.goto("/?lang=en#/");
  await expect(page.getByText("Nothing to review today.")).toBeVisible();

  // The one that was right rests for some days. The others were skipped and come tomorrow.
  await page.clock.setFixedTime(day(2));
  await page.reload();
  await check(page, "home-review");
  await page.getByRole("link", { name: "Start the review" }).click();
  await check(page, "review");
  await page.getByRole("button", { name: "Start the review" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Question 1 of/);
  await expect(page.getByRole("link", { name: step.title })).toBeVisible();
  await expect(page.getByText(e.prompt.slice(0, 30))).toHaveCount(0);
  while (await more.count()) await more.click();
  await page.getByRole("button", { name: "Finish the review" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Done for today");

  await page.clock.setFixedTime(day(20));
  await page.goto("/?lang=en#/review");
  await page.reload();
  const start = page.getByRole("button", { name: "Start the review" });
  await expect(start).toBeVisible();
  await start.click();
  // Now the first one is back too, and it goes wrong.
  const field = page.locator(".mr-number input:not([data-words])");
  while (!(await field.count())) await more.click();
  await field.fill("1");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await page.getByRole("button", { name: /^(Next question|See the result)$/ }).click();
  await page.clock.setFixedTime(day(21));
  await page.reload();
  await start.click();
  while (!(await field.count())) await more.click();
  await expect(field).toBeVisible();
});

test("a finished stage has a check without help, also with progress from before", async ({
  page,
}) => {
  const { roadmap } = await examples.bread();
  const [stage] = roadmap.stages;
  // As an earlier version of the app kept it.
  await page.addInitScript(
    (old) => localStorage.setItem("mindroads.progress", old),
    JSON.stringify({ done: { [roadmap.id]: stage!.stepIds }, open: {}, last: roadmap.id }),
  );
  await page.goto(`/?lang=en#/road/${roadmap.id}`);
  await expect(page.locator('.mr-skill-step[data-state="done"]')).toHaveCount(
    stage!.stepIds.length,
  );
  await check(page, "map-alone");
  await page.locator(".mr-checks").getByRole("link", { name: stage!.title }).click();
  await check(page, "alone");
  await page.getByRole("button", { name: "Start without help" }).click();
  await expect(page.getByText(/^Hint/)).toHaveCount(0);
  await expect(page.getByText("The answer opens after a try.")).toBeVisible();
  const more = page.getByRole("button", { name: "Skip this question" });
  while (await more.count()) await more.click();
  await page.getByRole("button", { name: "Back to the map" }).click();
  await expect(page.getByText(/^Last time: 0 of/)).toBeVisible();
  // Reading the old record again does not undo anything.
  await page.reload();
  await expect(page.getByText(/^Last time: 0 of/)).toBeVisible();
});
