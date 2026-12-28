import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { drawing, more, plan, scope, stages, step } from "../packages/engine/src/samples.ts";

/**
 * The create screens need the desktop core. Here Node plays the core: a store that survives a
 * reload, two web pages, and a model that recognises each request by the shape it asks for.
 */
const core = async (
  page: Page,
  options: {
    offline?: boolean;
    breaks?: number;
    hold?: RegExp;
    models?: string[];
    card?: number;
  } = {},
) => {
  const store = new Map<string, string>();
  const waiting: (() => void)[] = [];
  const settings = { ...options };
  let models = options.models ?? ["alpha.gguf", "beta.gguf"];
  const GB = 1024 ** 3;
  const hold = () => new Promise<void>((go) => waiting.push(go));
  let planned = 1;
  const answer = (schema: { properties: object }, asked: string): unknown => {
    const keys = Object.keys(schema.properties);
    if (keys.includes("fits"))
      return { fits: "yes", code: 'print("from R")', note: "R needs no import here." };
    if (keys.includes("risk")) return scope;
    if (keys.includes("same")) return { topicIsAbout: "a", textIsAbout: "a", same: "yes" };
    if (keys.includes("stages")) return stages;
    if (keys.includes("goal")) return more;
    if (keys.includes("steps")) return plan((planned += 2) - 2);
    if (keys.includes("explanation")) return step;
    const { n1 } = schema.properties as { n1?: { properties: object; type?: string } };
    if (n1?.type === "string") {
      const texts = JSON.parse(asked.slice(asked.lastIndexOf("\n{") + 1)) as Record<string, string>;
      // Not English any more, or it would be sent back.
      const other = (text: string) => text.replace(/[aeiou]/g, "å");
      return Object.fromEntries(
        Object.entries(texts).map(([key, text]) => [key, `${other(text)} på`]),
      );
    }
    if (n1 && "wrong" in n1.properties) return { n1: { names: "", wrong: "", code: "" } };
    if (n1 && "verdict" in n1.properties) return { n1: { missing: "", verdict: "supports" } };
    if (n1) return { n1: { reasoning: "Equal ones.", numbers: [1], words: "" } };
    return drawing;
  };
  await page.exposeFunction("playCore", async (command: string, args: Record<string, string>) => {
    switch (command) {
      case "model_list":
        return models;
      case "computer_scan":
        return {
          memoryTotal: 15.7 * GB,
          memoryFree: 9 * GB,
          diskFree: 120e9,
          threads: 8,
          sharedMemory: false,
          graphics: options.card
            ? [{ name: "Card X", total: options.card * GB, free: (options.card - 9) * GB }]
            : [],
          supported: true,
        };
      case "model_install":
        if (settings.hold?.test("install")) await hold();
        models = [
          ...models,
          args["id"] === "gemma-4-e2b" ? "gemma-4-e2b-it-q4_k_m.gguf" : `${args["id"]}-q4_k_m.gguf`,
        ];
        return null;
      case "model_remove":
        models = models.filter((m) => !m.startsWith(args["id"]!));
        return null;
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
        if (url.includes("/oembed"))
          return {
            url,
            contentType: "application/json",
            body: JSON.stringify({ title: "Dividers, seen slowly", author_name: "A teacher" }),
          };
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
              body: `<html><head><title>Divider</title></head><body><article><p>${text} ${"More about the voltage divider and its resistors. ".repeat(30)}</p></article></body></html>`,
            };
      }
      case "model_chat": {
        const { body } = args as unknown as {
          body: {
            messages: { content: string }[];
            response_format: { json_schema: { schema: { properties: object } } };
          };
        };
        const { schema } = body.response_format.json_schema;
        if (settings.hold?.test(Object.keys(schema.properties).join())) await hold();
        if (settings.breaks && "explanation" in schema.properties) {
          settings.breaks -= 1;
          throw new Error("the model program went away");
        }
        return JSON.stringify(answer(schema, body.messages.at(-1)!.content));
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
      invoke: async (
        command: string,
        args: { onEvent?: { id: number }; onProgress?: { id: number } },
      ) => {
        const { onEvent, onProgress, ...rest } = args;
        if (onProgress)
          callbacks.get(onProgress.id)!({
            index: 0,
            message: { stage: "download", done: 1.2e9, total: 3.1e9 },
          });
        const result = await w.playCore(command, rest);
        if (command !== "model_chat" || !onEvent) return result;
        const send = callbacks.get(onEvent.id)!;
        const choice = { delta: { content: result }, finish_reason: "stop" };
        const timings = {
          prompt_n: 1500,
          prompt_per_second: 300,
          predicted_n: 400,
          predicted_per_second: 20,
        };
        send({ index: 0, message: JSON.stringify({ choices: [choice], timings }) });
        return null;
      },
    };
  });
  return {
    store,
    settings,
    /** Only what waits now. The next one is held again. */
    letOne: async () => {
      await expect.poll(() => waiting.length).toBeGreaterThan(0);
      for (const go of waiting.splice(0)) go();
    },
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
      // Whatever lies under the bar at the top cannot be measured.
      await page.evaluate(() => window.scrollTo(0, 0));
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
  await expect(page.locator('[data-state="waiting"]')).toHaveCount(3);
  // It goes on by itself.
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
  expect([...fake.store.keys()].filter((id) => !id.endsWith(".gguf"))).toEqual([]);
});

test("a learner who is faster than the writing sees what comes next", async ({ page }) => {
  const fake = await core(page, { hold: /explanation/ });
  await ask(page);
  await page.getByRole("button", { name: "Plan my roadmap" }).click();
  await page.getByRole("button", { name: "Write these 4 steps" }).click();
  await expect(page.getByText("Writing: Step number 1")).toBeVisible();
  await fake.letOne();
  await page.getByRole("link", { name: "Start: Step number 1" }).click();
  await page.getByRole("button", { name: "Finish without the test" }).click();
  await expect(page.getByText(/^“Step number 2” comes next. It is still/)).toBeVisible();
  await check(page, "finished-waiting");
  // It opens from here, without a look at the map.
  fake.letGo();
  await page.getByRole("link", { name: "Next: Step number 2" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Step number 2");
});

test("one wish changes every step, on the plan, on the map and in a lesson", async ({ page }) => {
  const fake = await core(page);
  await ask(page);
  await page.getByRole("button", { name: "Plan my roadmap" }).click();
  await page.getByText("Change all steps").click();
  await page.getByLabel("What should be different in every step?").fill("No R, please");
  await page.getByRole("button", { name: "Use it for all steps" }).click();
  await expect(page.getByRole("button", { name: "Take out No R, please" })).toBeVisible();
  await check(page, "all-plan");
  await page.getByRole("button", { name: "Write these 4 steps" }).click();
  await expect(page.getByRole("button", { name: "Save as a file" })).toBeVisible();

  // An idea only fills the line, and nothing is written again before the learner says so.
  await page.getByText("Change all steps").click();
  await page.getByRole("button", { name: "More examples" }).click();
  await expect(page.getByLabel("What should be different in every step?")).toHaveValue(
    "More examples",
  );
  fake.settings.hold = /explanation/;
  await page.getByRole("button", { name: "Rewrite all 4 lessons" }).click();
  const stop = page.getByRole("button", { name: "Leave the others as they are" });
  await expect(stop).toBeVisible();
  await check(page, "all-map");
  await stop.click();
  await expect(stop).toHaveCount(0);
  fake.letGo();

  await page.getByRole("link", { name: /^Start: / }).click();
  await page.getByRole("button", { name: "Change", exact: true }).click();
  await page.getByRole("button", { name: "All steps" }).click();
  await check(page, "all-lesson");
  await page.getByLabel("What should be different in every step?").fill("Use a water tank");
  await page.getByRole("button", { name: "Rewrite all 4 lessons" }).click();
  await expect(page.getByText("1 earlier version")).toBeVisible();
  await expect(stop).toHaveCount(0);
});

test("steps that are missing are proposed first, and then written", async ({ page }) => {
  const fake = await core(page);
  await ask(page);
  await page.getByRole("button", { name: "Plan my roadmap" }).click();
  await page.getByRole("button", { name: "Write these 4 steps" }).click();
  await expect(page.getByRole("button", { name: "Save as a file" })).toBeVisible();

  fake.settings.hold = /goal/;
  await page.getByText("Add steps", { exact: true }).click();
  await page.getByLabel("What is missing?").fill("Show it to others");
  await page.getByRole("button", { name: "Plan the new steps" }).click();
  await expect(page.getByText("Planning the new steps")).toBeVisible();
  await check(page, "add-planning");
  // Taken back, its answer does not come after all.
  await page.getByRole("button", { name: "Leave it as it is" }).click();
  await fake.letOne();
  await page.getByRole("button", { name: "Plan the new steps" }).click();
  fake.letGo();

  await expect(page.getByRole("button", { name: "Add these 3 steps" })).toBeVisible();
  await check(page, "add-ready");
  // It waits for the learner, also after the app was closed.
  await page.reload();
  await page.getByRole("button", { name: "Take out Send them" }).click();
  await expect(page.locator(".mr-skill-step")).toHaveCount(4);
  fake.settings.hold = /explanation/;
  await page.getByRole("button", { name: "Add these 2 steps" }).click();
  await expect(page.locator(".mr-skill-step")).toHaveCount(6);
  await expect(page.getByText("4 of 6 steps written.")).toBeVisible();
  await check(page, "add-writing");
  fake.letGo();
  await expect(page.getByRole("button", { name: "Save as a file" })).toBeVisible();
  await expect(page.locator(".mr-skill-step")).toHaveCount(6);
});

test("a model that breaks off once is started again, and twice is said", async ({ page }) => {
  const fake = await core(page, { breaks: 1 });
  await ask(page);
  await page.getByRole("radio", { name: /^A first look/ }).check();
  await page.getByRole("button", { name: "Plan my roadmap" }).click();
  await page.getByRole("button", { name: "Write these 4 steps" }).click();
  await expect(page.getByRole("button", { name: "Save as a file" })).toBeVisible();
  await expect(page.locator('[data-state="waiting"]')).toHaveCount(0);
  await expect(page.getByText("the model program went away")).toHaveCount(0);

  fake.settings.breaks = 2;
  await ask(page);
  await page.getByRole("radio", { name: /^A first look/ }).check();
  await page.getByRole("button", { name: "Plan my roadmap" }).click();
  await page.getByRole("button", { name: "Write these 4 steps" }).click();
  await expect(page.getByText("the model program went away")).toBeVisible();
});

test("pausing in the middle of a step keeps the plan and starts it again", async ({ page }) => {
  const fake = await core(page, { hold: /explanation/ });
  await ask(page);
  await page.getByRole("button", { name: "Plan my roadmap" }).click();
  await page.getByRole("button", { name: "Write these 4 steps" }).click();
  await expect(page.getByText("Writing: Step number 1")).toBeVisible();
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByText("Paused.")).toBeVisible();
  await page.getByLabel("Model that writes it").selectOption("beta");
  await expect(page.getByLabel("Model that writes it")).toHaveValue("beta.gguf");
  // What the learner stopped stays stopped, also after the app was closed.
  await page.reload();
  await expect(page.getByText("Paused.")).toBeVisible();
  // The late answer of the stopped model must not count.
  fake.letGo();
  await expect(page.getByText("0 of 4 steps written.")).toBeVisible();
  await page.getByRole("button", { name: "Go on" }).click();
  await expect(page.getByRole("button", { name: "Save as a file" })).toBeVisible();
});

test("a second roadmap is planned at once and written after the first", async ({ page }) => {
  const fake = await core(page, { hold: /explanation/ });
  for (const _ of [1, 2]) {
    await ask(page);
    await page.getByRole("button", { name: "Plan my roadmap" }).click();
    if (_ === 2) {
      // The lesson that was begun is finished, then the plan comes before the next lesson.
      await expect(page.getByText(/^Waiting in line/)).toBeVisible();
      await check(page, "in-line");
      fake.letGo();
    }
    await page.getByRole("button", { name: "Write these 4 steps" }).click();
  }
  await expect(page.getByRole("button", { name: "Save as a file" })).toBeVisible();
  await page.goto("/?lang=en#/");
  await expect(page.getByText("steps written")).toHaveCount(0);
});

test("changing the plan and a step with words, and adding a video", async ({ page }) => {
  const fake = await core(page);
  await page.route("https://www.youtube-nocookie.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<p>player</p>" }),
  );
  await ask(page);
  await page.getByRole("button", { name: "Plan my roadmap" }).click();
  await page.getByLabel("Should the plan be different? Say how").fill("Add soldering");
  await page.getByRole("button", { name: "Plan again" }).click();
  await page.getByRole("button", { name: "Bring back the other plan" }).click();
  await expect(page.locator(".mr-skill-step")).toHaveCount(4);

  // One lesson, straight from the outline.
  await page.getByRole("button", { name: /^Step number 3/ }).click();
  await expect(page.getByText("This is only the outline.")).toBeVisible();
  await page.getByRole("button", { name: "Start with this lesson" }).click();
  await expect(page.getByRole("button", { name: "Save as a file" })).toBeVisible();
  await page.getByRole("button", { name: /^Step number 3/ }).click();
  await page.getByRole("link", { name: "Start this step" }).click();

  await page.goto(page.url().replace("?lang=en", "?lang=en&all"));
  await expect(page.getByRole("heading", { name: "Read more" })).toBeVisible();
  await expect(page.getByRole("button", { name: /supported by a source/ })).toBeVisible();

  fake.settings.hold = /explanation/;
  await page.getByRole("button", { name: "Change", exact: true }).click();
  await page.getByLabel("What should be different?").fill("Use a water tank");
  await page.getByRole("button", { name: "Rewrite" }).click();
  await expect(page.locator(".mr-working [aria-current=step]")).toHaveText("Write");
  await check(page, "rewriting");
  fake.letGo();
  await expect(page.getByRole("region", { name: "A new version is ready." })).toBeVisible();
  await check(page, "compare");
  await page.getByRole("button", { name: "Now", exact: true }).click();
  await page.getByRole("button", { name: "Use the new version" }).click();
  await page.getByText("1 earlier version").click();
  await page.getByRole("button", { name: "Go back to version 1" }).click();
  await expect(page.getByText("1 earlier version")).toBeVisible();

  const link = page.getByLabel("Paste the link of a video to watch it here");
  await link.fill("https://example.org/watch?v=aircAruvnKk");
  await page.getByRole("button", { name: "Add video" }).click();
  await expect(page.getByRole("alert")).toContainText("not the link of a YouTube video");
  await link.fill("https://youtu.be/aircAruvnKk");
  await page.getByRole("button", { name: "Add video" }).click();
  await expect(page.getByRole("button", { name: "Take out Dividers, seen slowly" })).toBeVisible();
  const play = page.getByRole("button", { name: /^Dividers, seen slowly/ });
  await expect(play).toBeVisible();
  await check(page, "video");
  await expect(page.locator("iframe")).toHaveCount(0);
  await play.click();
  await expect(page.locator("iframe")).toHaveAttribute("src", /embed\/aircAruvnKk/);
  await expect(page.getByRole("link", { name: "Open in your browser" })).toBeVisible();
});

test("a computer without a model gets one that fits", async ({ page }) => {
  const fake = await core(page, { models: [], hold: /install/ });
  await ask(page);
  await expect(page.getByText("Suggested for this computer")).toBeVisible();
  await expect(page.getByRole("button", { name: "Plan my roadmap" })).toBeDisabled();
  await check(page, "new-no-model");
  await page.getByRole("button", { name: /^Get / }).click();
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "39");
  await check(page, "getting");
  fake.letGo();
  // Tried once, so the time is measured and not a guess.
  await expect(page.getByText("About 2 minutes for each lesson")).toBeVisible();
  await page.getByRole("button", { name: "Plan my roadmap" }).click();
  await expect(page.getByRole("button", { name: "Write these 4 steps" })).toBeVisible();

  await page.getByRole("link", { name: "Models" }).click();
  await expect(page.getByText("Measured here:").first()).toBeVisible();
  await check(page, "models");
  await page.getByRole("button", { name: /^Remove / }).click();
  await page.getByRole("button", { name: /^Remove it and free/ }).click();
  await expect(page.getByRole("button", { name: /^Remove / })).toHaveCount(0);
});

test("a busy graphics card changes the suggestion", async ({ page }) => {
  await core(page, { models: [], card: 16 });
  await page.goto("/?lang=en#/models");
  await expect(page.getByText("Card X, 7 GB free of 16 GB")).toBeVisible();
  await expect(page.getByText(/writes better and fits too/)).toBeVisible();
  await check(page, "models-card");
});

test("without internet it says so, and goes on only when told", async ({ page }) => {
  const fake = await core(page, { offline: true });
  await ask(page);
  await page.getByRole("button", { name: "Plan my roadmap" }).click();
  await expect(page.getByRole("alert")).toContainText("No source could be read");
  await check(page, "offline");
  await page.getByRole("button", { name: "Go on without sources" }).click();
  await expect(page.getByRole("button", { name: "Write these 4 steps" })).toBeVisible();
  expect([...fake.store.keys()].filter((id) => !id.endsWith(".gguf"))).toHaveLength(1);
});

test("the web version does not offer what it cannot do", async ({ page }) => {
  await page.goto("/?lang=en#/new/Rust");
  await expect(page.locator(".mr-card")).toHaveCount(4);
  await expect(page.getByLabel("What do you want to learn?")).toHaveCount(0);
});

test("a lesson is read in Swedish, and the original is one press away", async ({ page }) => {
  const fake = await core(page);
  await page.goto("/?lang=en#/");
  await page.getByRole("link", { name: "Sensors and electronics" }).click();
  fake.settings.hold = /n1/;
  await page.getByLabel("Read in").selectOption("sv");
  await expect(page.getByText(/^Translating into Swedish: 0%/)).toBeVisible();
  await check(page, "read-working");
  fake.letGo();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/ på$/);
  await expect(page.getByText(/^Translated by your computer/)).toBeVisible();
  await check(page, "read-map");

  await page.getByRole("link", { name: /^Start: .* på$/ }).click();
  await expect(page.locator("article")).toHaveAttribute("lang", "sv");
  await expect(page.locator("article h1")).toHaveText(/ på$/);
  await page.getByText("Key words in English").click();
  await check(page, "read-lesson");
  await page.getByRole("button", { name: "Show the original" }).click();
  await expect(page.locator("article")).toHaveAttribute("lang", "en");
  // It is there already, also after the app was closed, and no model is asked again.
  await page.reload();
  fake.settings.hold = /./;
  await page.getByRole("button", { name: "Show in Swedish" }).click();
  await expect(page.locator("article h1")).toHaveText(/ på$/);
  // A test begins in that language too.
  await page.getByRole("button", { name: "Start the test" }).click();
  await expect(page.locator("article")).toHaveAttribute("lang", "sv");
});

test("a snippet names its language, and can be had in another one", async ({ page }) => {
  const fake = await core(page);
  await page.goto("/?lang=en#/");
  await page.getByRole("link", { name: "Sensors and electronics" }).click();
  const code = page.locator('figure[data-visual="code"]').first();
  const links = await page.evaluate(() => location.hash);
  await page.locator(".mr-skill-step").last().waitFor();
  const steps = await page.locator(".mr-skill-step").count();
  for (let i = 0; i < steps && (await code.count()) === 0; i += 1) {
    await page.goto(`/?lang=en${links}`);
    await page.locator(".mr-skill-step").nth(i).click();
    await page.getByRole("link", { name: "Start this step" }).click();
    await page.locator("article h1").waitFor();
  }
  const own = await code.locator("pre").textContent();
  await expect(code.getByLabel("Code in")).toHaveValue("python");
  fake.settings.hold = /fits/;
  await code.getByLabel("Code in").selectOption("r");
  await expect(code.getByText(/^Writing this snippet in R/)).toBeVisible();
  await expect(code.locator("pre")).toHaveText(own!);
  fake.letGo();
  await expect(code.locator("pre")).toHaveText('print("from R")');
  await expect(code.getByText(/^R needs no import here/)).toBeVisible();
  await check(page, "code-lesson");
  await page.reload();
  await expect(code.locator("pre")).toHaveText('print("from R")');
  await code.getByLabel("Code in").selectOption("python");
  await expect(code.locator("pre")).toHaveText(own!);
});
