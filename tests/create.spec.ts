import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { drawing, plan, scope, stages, step } from "../packages/engine/src/samples.ts";

/**
 * The create screens need the desktop core. Here Node plays the core: a store that survives a
 * reload, two web pages, and a model that recognises each request by the shape it asks for.
 */
const core = async (page: Page, options: { offline?: boolean; hold?: RegExp } = {}) => {
  const store = new Map<string, string>();
  const waiting: (() => void)[] = [];
  const settings = { ...options };
  let planned = 1;
  const answer = (schema: { properties: object }): unknown => {
    const keys = Object.keys(schema.properties);
    if (keys.includes("risk")) return scope;
    if (keys.includes("stages")) return stages;
    if (keys.includes("steps")) return plan((planned += 2) - 2);
    if (keys.includes("explanation")) return step;
    if (keys.includes("verdicts"))
      return { verdicts: [{ number: 1, missing: "", verdict: "supports" }] };
    if (keys.includes("answers"))
      return { answers: [{ number: 1, reasoning: "Equal ones.", option: 1, order: [] }] };
    return drawing;
  };
  await page.exposeFunction("playCore", async (command: string, args: Record<string, string>) => {
    switch (command) {
      case "model_list":
        return ["alpha.gguf", "beta.gguf"];
      case "model_start":
        return { loadMs: 1 };
      case "store_list":
        return [...store.values()];
      case "store_put":
        store.set(args["id"]!, args["value"]!);
        return null;
      case "store_remove":
        store.delete(args["id"]!);
        return null;
      case "fetch_page": {
        const url = args["url"]!;
        if (settings.offline) throw new Error("no connection");
        const text = "A divider lowers the voltage in proportion to its two resistors.";
        return url.includes("/w/api.php")
          ? {
              url,
              contentType: "application/json",
              body: JSON.stringify({ query: { pages: [{ title: "Voltage divider", index: 1 }] } }),
            }
          : {
              url,
              contentType: "text/html",
              body: `<article><p>${text} ${"More about the voltage divider and its resistors. ".repeat(30)}</p></article>`,
            };
      }
      case "model_chat": {
        const { body } = args as unknown as {
          body: { response_format: { json_schema: { schema: { properties: object } } } };
        };
        const { schema } = body.response_format.json_schema;
        if (settings.hold?.test(Object.keys(schema.properties).join()))
          await new Promise<void>((go) => waiting.push(go));
        return JSON.stringify(answer(schema));
      }
      default:
        return null;
    }
  });
  await page.addInitScript(() => {
    const callbacks = new Map<number, (message: unknown) => void>();
    const w = window as unknown as Record<string, unknown> & {
      playCore: (command: string, args: unknown) => Promise<unknown>;
    };
    w["isTauri"] = true;
    let last = 0;
    w["__TAURI_INTERNALS__"] = {
      transformCallback: (callback: (message: unknown) => void) => {
        callbacks.set((last += 1), callback);
        return last;
      },
      unregisterCallback: (id: number) => callbacks.delete(id),
      invoke: async (command: string, args: { onEvent?: { id: number } }) => {
        const { onEvent, ...rest } = args;
        const result = await w.playCore(command, rest);
        if (command !== "model_chat" || !onEvent) return result;
        const send = callbacks.get(onEvent.id)!;
        const choice = { delta: { content: result }, finish_reason: "stop" };
        send({ index: 0, message: JSON.stringify({ choices: [choice] }) });
        return null;
      },
    };
  });
  return {
    store,
    settings,
    letGo: () => {
      delete settings.hold;
      for (const go of waiting.splice(0)) go();
    },
  };
};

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
const ask = async (page: Page) => {
  await page.goto("/?lang=en#/");
  await page.getByLabel("What do you want to learn?").fill("Sensors & 50% more");
  await page.getByRole("button", { name: "Make a roadmap" }).click();
  await expect(page.getByLabel("Topic", { exact: true })).toHaveValue("Sensors & 50% more");
};

test("from a typed topic to a step, closing the app halfway", async ({ page }) => {
  const fake = await core(page, { hold: /explanation/ });
  await ask(page);
  await page.getByRole("radio", { name: /^A first look/ }).check();
  await check(page, "new");
  await page.getByRole("button", { name: "Plan my roadmap" }).click();

  // The plan waits for the learner.
  await expect(page.getByRole("button", { name: "Write these 4 steps" })).toBeVisible();
  await expect(page.locator(".mr-skill-step")).toHaveCount(4);
  await page.getByRole("button", { name: /^Step number 2/ }).click();
  await check(page, "plan-sheet");
  await page.getByLabel("Name of the step").fill("Choose resistors");
  await page.getByRole("button", { name: "Rename" }).click();
  await expect(page.getByRole("dialog", { name: "Choose resistors" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /^Step number 3/ }).click();
  await page.getByRole("button", { name: "Take this step out" }).click();
  await expect(page.locator(".mr-skill-step")).toHaveCount(3);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await check(page, "plan");

  await page.getByRole("button", { name: "Write these 3 steps" }).click();
  await expect(page.getByText("Writing: Step number 1")).toBeVisible();
  await page.getByRole("button", { name: /^Step number 4/ }).click();
  await page.getByRole("button", { name: "Write this step next" }).click();
  await expect(page.getByText("This step is written next")).toBeVisible();
  await page.keyboard.press("Escape");

  // The app closes in the middle of a step, and nothing before it is lost.
  await page.reload();
  await expect(page.getByText("Paused. Everything so far is saved.")).toBeVisible();
  await expect(page.locator('[data-state="waiting"]')).toHaveCount(3);
  await page.getByRole("button", { name: "Go on" }).click();
  await expect(page.getByText("Writing: Step number 4")).toBeVisible();
  // It shows what it is doing, and that time passes.
  await expect(page.locator(".mr-working [aria-current=step]")).toHaveText("Write");
  await expect(page.locator(".mr-time")).not.toHaveText("0:00");
  await check(page, "writing");
  fake.letGo();
  await expect(page.getByRole("button", { name: "Save as a file" })).toBeVisible();
  await expect(page.locator('[data-state="waiting"]')).toHaveCount(0);

  await page.getByRole("link", { name: "Start: Step number 1" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Step number 1");
  await page.goto("/?lang=en#/");
  await expect(page.locator(".mr-card")).toHaveCount(5);
  await check(page, "home-app");
  await page.getByRole("link", { name: "Measure the world" }).click();
  await page.getByRole("button", { name: "Delete this roadmap" }).click();
  await expect(page.getByRole("button", { name: "Keep it" })).toBeFocused();
  await page.getByRole("button", { name: "Delete roadmap" }).click();
  await expect(page.locator(".mr-card")).toHaveCount(4);
  expect(fake.store.size).toBe(0);
});

test("pausing in the middle of a step keeps the plan and starts it again", async ({ page }) => {
  const fake = await core(page, { hold: /explanation/ });
  await ask(page);
  await page.getByRole("button", { name: "Plan my roadmap" }).click();
  await page.getByRole("button", { name: "Write these 4 steps" }).click();
  await expect(page.getByText("Writing: Step number 1")).toBeVisible();
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByText("Paused.")).toBeVisible();
  // The late answer of the stopped model must not count.
  fake.letGo();
  await expect(page.getByText("0 of 4 steps written.")).toBeVisible();
  await page.getByRole("button", { name: "Go on" }).click();
  await expect(page.getByRole("button", { name: "Save as a file" })).toBeVisible();
});

test("without internet it says so, and goes on only when told", async ({ page }) => {
  const fake = await core(page, { offline: true });
  await ask(page);
  await page.getByRole("button", { name: "Plan my roadmap" }).click();
  await expect(page.getByRole("alert")).toContainText("No source could be read");
  await check(page, "offline");
  await page.getByRole("button", { name: "Go on without sources" }).click();
  await expect(page.getByRole("button", { name: "Write these 4 steps" })).toBeVisible();
  expect(fake.store.size).toBe(1);
});

test("the web version does not offer what it cannot do", async ({ page }) => {
  await page.goto("/?lang=en#/new/Rust");
  await expect(page.locator(".mr-card")).toHaveCount(4);
  await expect(page.getByLabel("What do you want to learn?")).toHaveCount(0);
});
