import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readExams, writeRoadmapFile } from "../packages/format/src/index.ts";
import { pdfOf } from "../packages/retrieval/src/pdf.sample.ts";
import { examples } from "../apps/desktop/src/examples/index.ts";
import {
  drawing,
  more,
  nothingWrong,
  plan,
  scope,
  solution,
  stages,
  step,
} from "../packages/engine/src/samples.ts";

const EXAM = [1, 2, 3]
  .map((n) => `${n} The divider number ${n} is loaded.\nWhich answer is best?\nIt drops\nIt rises`)
  .join("\n")
  .padEnd(400, " and so on");
/**
 * The create screens need the desktop core. Here Node plays the core: a store that survives a
 * reload, two web pages, and a model that recognises each request by the shape it asks for.
 */
const core = async (
  page: Page,
  options: {
    offline?: boolean;
    /** How often a roadmap was handed to the hub. */
    sent?: number;
    /** Somebody is signed in on the hub. */
    signedIn?: boolean;
    /** Copies that went online, and pages that were opened there. */
    kept?: number;
    opened?: string[];
    /** So often the site is older than the app, and does not know exams. */
    old?: number;
    /** Old exams that went online, as the bytes of the file. */
    exams?: number[][];
    /** What readers wrote, and what became of it. */
    wishes?: {
      id: string;
      roadmap: string;
      step: string;
      author: string;
      body: string;
      date: string;
    }[];
    closed?: string[];
    /** A version that is newer, and whether it was put in place. */
    newer?: { version: string; notes: string };
    renewed?: number;
    broken?: boolean;
    /** What was written in the window of the assistant. */
    written?: string[];
    /** What the app answered to the assistant. */
    answers?: string[];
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
    if (keys.includes("results")) return solution;
    if (keys.includes("meaning"))
      return { expression: "x", word: "mot du modèle", meaning: "une petite explication" };
    if (keys.includes("mistakes")) {
      const words = asked.slice(asked.lastIndexOf("<learner>") + 9);
      const both = words.includes("resistors");
      return {
        points: [
          { number: 1, said: "yes", quote: "ratio" },
          { number: 2, said: both ? "yes" : "no", quote: both ? "resistors" : "" },
        ],
        mistakes: both ? [] : [{ quote: "nothing else", why: "Something else does matter." }],
      };
    }
    if (keys.includes("translation")) return { translation: "Une phrase entière." };
    if (keys.includes("terms")) {
      const lesson = asked.slice(asked.lastIndexOf("<lesson>") + 8);
      const found = [...new Set(lesson.match(/\b[a-z]{7,}\b/g))].slice(0, 5);
      return { terms: found.map((term) => ({ term, word: `mot ${term.toUpperCase()}` })) };
    }
    if (keys.includes("fits"))
      return { fits: "yes", code: 'print("from R")', note: "R needs no import here." };
    if (keys.includes("risk")) return scope;
    if (keys.includes("everyLesson"))
      return {
        everyLesson: asked.includes("cartoons") ? ["use cartoons", "start with a joke"] : [],
      };
    if (keys.includes("same")) return { topicIsAbout: "a", textIsAbout: "a", same: "yes" };
    if (keys.includes("question1"))
      return Object.fromEntries(
        keys.map((key, i) => [key, { needs: "how dough rises", lesson: i < 3 ? 1 : 0 }]),
      );
    if (keys.some((x) => /^q\d+$/.test(x)))
      return Object.fromEntries(
        keys.map((key) => [key, { tests: `how a ${key} divider works`, area: "Circuits" }]),
      );
    if (keys.includes("lessonOf")) {
      const { lessonOf } = schema.properties as { lessonOf: { properties: object } };
      const numbers = Object.keys(lessonOf.properties);
      return {
        titles: ["Dividers", "Noise"],
        lessonOf: Object.fromEntries(numbers.map((x, i) => [x, i % 3 === 2 ? 2 : 1])),
      };
    }
    if (keys.includes("isPlan") && asked.includes("Which answer is best"))
      return { isPlan: "exam", points: [], alsoNamed: [] };
    if (keys.includes("isPlan"))
      return asked.includes("Kirchhoff")
        ? {
            isPlan: "yes",
            points: [
              { quote: "analysera nät med Ohms och Kirchhoffs lagar", point: "Analyse circuits" },
              { quote: "förenkla nät med Thevenin", point: "Simplify circuits with Thevenin" },
            ],
            alsoNamed: [],
          }
        : { isPlan: "no", points: [], alsoNamed: [] };
    const shape = JSON.stringify(schema);
    if (keys.includes("stages"))
      return {
        ...(keys.includes("outcomes") ? { outcomes: scope.outcomes } : {}),
        stages: stages.stages.map((x, i) =>
          shape.includes('"covers"') ? { ...x, covers: [i + 1] } : x,
        ),
      };
    if (keys.includes("goal")) return more;
    if (keys.includes("steps")) {
      const { steps } = plan((planned += 2) - 2);
      // The first lesson that exists is used again. The point of the second stage is forgotten.
      return {
        steps: steps.map((x, i) => ({
          ...x,
          ...(shape.includes('"covers"')
            ? { covers: i === 0 && asked.includes("Plan stage 1") ? [1] : [] }
            : {}),
          ...(shape.includes('"existing"')
            ? { existing: i === 0 && asked.includes("Plan stage 1") ? 1 : 0 }
            : {}),
        })),
      };
    }
    if (keys.includes("parts")) return nothingWrong;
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
        return [...store].flatMap(([key, value]) =>
          key.startsWith(`${args["kind"]} `) ? [value] : [],
        );
      case "store_put":
        store.set(`${args["kind"]} ${args["id"]}`, args["value"]!);
        return null;
      case "store_remove":
        store.delete(`${args["kind"]} ${args["id"]}`);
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
        if (url.includes("robots.txt")) throw new Error("the page answered with status 404");
        if (url.includes("/closed")) throw new Error("the page answered with status 403");
        if (url.includes("/exams"))
          return {
            url,
            contentType: "text/html",
            body: `<html><head><title>Old exams</title></head><body><main><h1>The exam</h1><p>${"The exam takes one day and has questions with several choices. ".repeat(8)}</p>${Array.from({ length: 14 }, (_, i) => `<p>${2026 - i}-05-21</p><p><a href="/files/paper-${i}.pdf">Part one, with a rather long name and the official answers</a></p>`).join("")}</main></body></html>`,
          };
        if (url.includes("/course"))
          return {
            url,
            contentType: "text/html",
            body: `<html><head><title>Sensorer och elektronik</title></head><body><main><h1>Kursplan</h1><p>${"Kursen behandlar sensorer och elektroniska komponenter. ".repeat(8)}</p><ul><li>analysera nät med Ohms och Kirchhoffs lagar,</li><li>förenkla nät med Thevenin,</li></ul></main></body></html>`,
          };
        if (url.includes("wiktionary.org"))
          return {
            url,
            contentType: "application/json",
            body: JSON.stringify({
              query: {
                pages: new URL(url).searchParams
                  .get("titles")!
                  .split("|")
                  .map((title) => ({
                    title,
                    ...(title === "the"
                      ? {
                          revisions: [
                            {
                              slots: { main: { content: "* French: {{t+|fr|le}}, {{t+|fr|la}}" } },
                            },
                          ],
                        }
                      : { missing: true }),
                  })),
              },
            }),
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
      case "assistant_listen":
        return "C:\\Program Files\\Mindroads\\mindroads.exe";
      case "assistant_connect":
        return args["name"] === "claude";
      case "assistant_open":
        settings.written = [...(settings.written ?? []), args["text"]!];
        return settings.written.length > 1;
      case "assistant_answer":
        settings.answers = [...(settings.answers ?? []), args["text"]!];
        return null;
      case "hub_connect":
        return "ABCD-2345";
      case "hub_connected":
        return (settings.signedIn = true);
      case "hub_me":
        return settings.signedIn ? { name: "Ada", email: "ada@example.org", news: 2 } : null;
      case "hub_keep":
        settings.kept = (settings.kept ?? 0) + 1;
        return "/kept/abc";
      case "update_version":
        return { version: "0.1.0", installed: settings.newer !== undefined };
      case "update_look":
        return settings.newer ?? null;
      case "update_get":
        if (settings.hold?.test("update")) await hold();
        if (settings.broken) throw new Error("the signature is wrong");
        return null;
      case "update_install":
        settings.renewed = (settings.renewed ?? 0) + 1;
        return null;
      case "hub_exams":
        if (settings.old) {
          settings.old -= 1;
          throw new Error("the hub answered with status 403");
        }
        settings.exams = [...(settings.exams ?? []), Object.values(args).map(Number)];
        return null;
      case "hub_wishes":
        return settings.wishes ?? [];
      case "hub_close_wish":
        settings.closed = [...(settings.closed ?? []), `${args["id"]} ${args["how"]}`];
        settings.wishes = (settings.wishes ?? []).filter((w) => w.id !== args["id"]);
        return null;
      case "hub_open":
        settings.opened = [...(settings.opened ?? []), args["hub"]! + args["path"]!];
        return null;
      case "hub_leave":
        settings.signedIn = false;
        return null;
      case "send_to_hub":
        settings.sent = (settings.sent ?? 0) + 1;
        return null;
      case "fetch_file":
        if (args["url"]!.includes("paper-1.")) throw new Error("the page answered with status 404");
        if (args["url"]!.includes("curves"))
          return [
            ...pdfOf(
              [1, 2, 3].map((n) => [
                `${n} This is the curve of divider number ${n} in the laboratory.`,
                ...(n === 1 ? ["@"] : []),
                `What does the voltage of divider ${n} do?`,
                ">It rises",
                "+>It drops",
                ">It stays the same",
              ]),
            ),
          ];
        return [...Buffer.from(EXAM)];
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
        args: {
          onEvent?: { id: number };
          onProgress?: { id: number };
          onAsked?: { id: number };
        },
      ) => {
        const { onEvent, onProgress, onAsked, ...rest } = args;
        if (onAsked) {
          let index = 0;
          w["askAssistant"] = (line: string) => {
            callbacks.get(onAsked.id)!({ index, message: { id: index, line } });
            index += 1;
          };
        }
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
      const wide = await page.evaluate(() =>
        [...document.querySelectorAll("body *")]
          .filter((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth)
          .slice(0, 5)
          .map((e) => `${e.tagName}.${e.className} ${e.textContent.slice(0, 40)}`),
      );
      expect(extra, `${name} scrolls sideways at ${width}: ${wide.join("; ")}`).toBeLessThanOrEqual(
        0,
      );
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

test("sharing works without an account, and with one the person chooses who sees it", async ({
  page,
}) => {
  const { settings } = await core(page);
  const { roadmap } = await examples.bread();
  await page.goto(`/?lang=en#/road/${roadmap.id}`);
  await page.getByRole("button", { name: "Share with others" }).click();
  await expect(page.getByText("Your progress and your notes stay on this computer.")).toBeVisible();
  await check(page, "share");
  await page.getByRole("button", { name: "Continue in the browser without" }).click();
  await expect(page.getByText("Go on in your browser.")).toBeVisible();
  expect(settings.sent).toBe(1);

  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("ABCD-2345")).toBeVisible();
  await page.getByRole("button", { name: "Continue in the browser", exact: true }).click();
  await expect.poll(() => settings.opened).toEqual(["https://mindroads.kndev.org/kept/abc"]);
  expect(settings).toMatchObject({ sent: 1, kept: 1 });
});

test("signing in, keeping roadmaps online only after a yes, and signing out", async ({ page }) => {
  const { settings } = await core(page);
  await page.goto("/?lang=en#/account");
  await expect(page.getByText("What an account is for")).toBeVisible();
  await check(page, "account-out");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("ABCD-2345")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ada" })).toBeVisible();
  await check(page, "account-in");
  // The roadmap of this person, which they opened from a file.
  await page.goto("/?lang=en#/");
  await page.locator("input[type=file]").setInputFiles({
    name: "bread.mindroad",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(await writeRoadmapFile(await examples.bread())),
  });
  await expect(page).toHaveURL(/#\/road\//);
  await page.goto("/?lang=en#/account");
  await expect(page.getByRole("button", { name: "Yes, keep them online" })).toBeVisible();
  // Longer than the app waits before it sends anything.
  await page.waitForTimeout(6000);
  expect(settings.kept).toBeUndefined();
  await page.getByRole("button", { name: "Yes, keep them online" }).click();
  // Only that one, not the examples that come with the app, and only once.
  await expect.poll(() => settings.kept, { timeout: 15_000 }).toBe(1);
  await check(page, "account-online");
  await page.reload();
  await page.waitForTimeout(6000);
  expect(settings.kept).toBe(1);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("What an account is for")).toBeVisible();
});

/** Plays the learner's assistant: a call goes in through the core, and the answer comes back. */
const assistantOf =
  (page: Page, settings: { answers?: string[] }) => async (name: string, given: object) => {
    const before = settings.answers?.length ?? 0;
    const params = { name, arguments: given };
    const line = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params });
    await page.evaluate(
      (x) => (window as unknown as { askAssistant: (x: string) => void }).askAssistant(x),
      line,
    );
    await expect.poll(() => settings.answers?.length ?? 0).toBe(before + 1);
    const { result } = JSON.parse(settings.answers!.at(-1)!) as {
      result: { content: { text: string }[] };
    };
    return result.content[0]!.text;
  };

test("an assistant proposes a repair, and only a yes changes the lesson", async ({ page }) => {
  const { settings } = await core(page);
  const { roadmap, steps } = await examples.bread();
  await page.goto("/?lang=en#/models");
  await page.getByRole("link", { name: "Use my own assistant" }).click();
  await check(page, "assistant-off");
  await page.getByLabel("Let my assistant connect").check();
  await page.getByRole("button", { name: "Connect Codex" }).click();
  await expect(page.getByText("Codex was not found")).toBeVisible();
  await page.getByRole("button", { name: "Connect Claude Code" }).click();
  await expect(page.getByText("Claude Code knows Mindroads now")).toBeVisible();
  await page.getByText("Connect it by hand").click();
  await expect(page.getByText("claude mcp add --scope user mindroads")).toBeVisible();
  await check(page, "assistant-on");

  await page.goto(`/?lang=en#/road/${roadmap.id}`);
  await page.getByRole("button", { name: "Check with your assistant" }).click();
  await page.getByLabel("Which lessons?").fill("1");
  await check(page, "check-ask");
  await page.getByRole("button", { name: "Ask for a check" }).click();
  await expect(page.getByText("1 lesson of 1 still to check.")).toBeVisible();
  await check(page, "check-say");
  // The first time, this computer does not know the links of Claude Code yet.
  await page.getByRole("button", { name: "Open Claude Code" }).click();
  await expect(page.getByText("cannot open Claude Code from here yet")).toBeVisible();
  await page.getByRole("button", { name: "Open Claude Code" }).click();
  await expect(page.getByText("Look for the window")).toBeVisible();
  expect(settings.written?.[1]).toBe("Check my Mindroads lessons. Use the Mindroads tools.");

  const call = assistantOf(page, settings);
  const at = { request: roadmap.id, lesson: 1 };
  expect(await call("list_requests", {})).toContain(roadmap.title);
  const { blocks } = JSON.parse(await call("read_lesson", at)) as {
    blocks: { id: string; type: string; body: string }[];
  };
  const block = blocks.find((b) => b.type === "text")!;
  const reason = "The sentence was not complete.";
  const next = { ...block, body: `${block.body}\n\nThis sentence came from the assistant.` };
  expect(await call("propose_fix", { ...at, block: next, reason, weight: "wrong" })).toContain(
    "Saved",
  );
  await call("finish_lesson", { ...at, checkedBy: "Claude Test", note: "One thing." });

  const lesson = `/?lang=en#/road/${roadmap.id}/${roadmap.stages[0]!.stepIds[0]!}`;
  await page.goto(lesson);
  await expect(page.getByText("calls itself Claude Test")).toBeVisible();
  await expect(page.getByText("This sentence came from the assistant.")).toHaveCount(0);
  // What it found is still there after the app was closed.
  await page.reload();
  await page.getByRole("link", { name: "See 1 proposal" }).click();
  await expect(page.getByText(reason)).toBeVisible();
  await check(page, "check-found");
  await page.getByRole("button", { name: "Take it over" }).click();
  await expect(page.getByText("Nothing to decide here.")).toBeVisible();
  await page.goto(lesson);
  await expect(page.getByText("This sentence came from the assistant.")).toBeVisible();
  await expect(page.getByText("calls itself Claude Test")).toBeVisible();
  expect(Object.keys(steps).length).toBeGreaterThan(1);
});

test("the learner can give a roadmap another name", async ({ page }) => {
  await core(page);
  const { roadmap } = await examples.bread();
  await page.goto(`/?lang=en#/road/${roadmap.id}`);
  await page.getByRole("button", { name: "Rename the roadmap" }).click();
  const name = page.getByLabel("Name of this roadmap");
  await expect(name).toHaveValue(roadmap.title);
  await name.press("Escape");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(roadmap.title);
  await check(page, "road-named");
  await page.getByRole("button", { name: "Rename the roadmap" }).click();
  await name.fill("My bread");
  await check(page, "road-rename");
  await name.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("My bread");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("My bread");
  await page.goto("/?lang=en#/");
  await expect(page.getByRole("link", { name: "My bread" }).first()).toBeVisible();
});

test("an assistant plans a roadmap, the learner accepts it, and it writes the lesson", async ({
  page,
}) => {
  const { settings } = await core(page);
  const call = assistantOf(page, settings);
  await page.goto("/?lang=en#/new/Voltage dividers");
  await page.getByRole("radio", { name: /My own Claude Code or Codex/ }).check();
  await check(page, "new-assistant");
  await page.getByRole("button", { name: "Give it to my assistant" }).click();
  await expect(page.getByText("Plan my Mindroads roadmap.")).toBeVisible();
  await check(page, "build-plan");
  const [{ request }] = JSON.parse(await call("list_requests", {})) as [{ request: string }];
  const { queries: _, ...about } = scope;
  const lessons = plan(1).steps.map((x, i) => ({ ...x, needs: i ? [1] : [] }));
  const stages = [{ title: "First light", goal: "Light a lamp", steps: lessons }];
  await call("save_plan", { request, plan: { ...about, stages }, writtenBy: "Claude Test" });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(scope.title);
  await expect(page.getByText("Your assistant made this plan.")).toBeVisible();
  await check(page, "build-approve");
  await page.getByRole("button", { name: "Write these 2 steps" }).click();
  await expect(page.getByText("Write the lessons of my Mindroads roadmap.")).toBeVisible();
  const { pictures: __, ...content } = step;
  content.explanation = content.explanation.map((x) => ({ ...x, facts: [] }));
  content.readMore = [];
  const picture = { card: 0, type: "formula", ...drawing, caption: "Watch the ratio of the two." };
  const sent = { request, lesson: 1, sourceIds: [], content, drawings: [picture], sure: true };
  expect(await call("save_lesson", sent)).toContain('"saved":true');
  await expect(page.getByText("1 of 2")).toBeVisible();
  await check(page, "build-write");
  await page.getByRole("link", { name: /^Start/ }).click();
  await expect(page.getByText("Two resistors share the voltage.").first()).toBeVisible();
  // The one that is left can be written here instead.
  await page.goBack();
  await page.getByRole("button", { name: "Go on with the model on this computer" }).click();
  await page.getByRole("button", { name: "Yes, go on here" }).click();
  await expect(page.getByText("Plan my Mindroads roadmap.")).toHaveCount(0);
});

test("another hub can be chosen, and is remembered", async ({ page }) => {
  await core(page);
  await page.goto("/?lang=en#/account");
  await page.getByText("Another hub").click();
  await expect(page.getByLabel("Address of the hub")).toHaveValue("https://mindroads.kndev.org");
  await page.getByLabel("Address of the hub").fill("not an address");
  await page.getByRole("button", { name: "Use this address" }).click();
  await expect(page.getByText("This is not an address.")).toBeVisible();
  await page.getByLabel("Address of the hub").fill("roads.example.org");
  await page.getByRole("button", { name: "Use this address" }).click();
  await page.reload();
  await page.getByText("Another hub").click();
  await expect(page.getByLabel("Address of the hub")).toHaveValue("https://roads.example.org");
});

test("from a typed topic to a step, closing the app halfway", async ({ page }) => {
  const fake = await core(page, { hold: /explanation/ });
  await ask(page);
  await page.getByRole("radio", { name: /^A first look/ }).check();
  await check(page, "new");
  await page.getByRole("button", { name: "Plan my roadmap" }).click();

  // The plan waits for the learner.
  await expect(page.getByRole("button", { name: "Write these 4 steps" })).toBeVisible();
  await expect(page.locator(".mr-skill-step")).toHaveCount(4);
  await page.getByRole("button", { name: /^2\. Step number 2/ }).click();
  await check(page, "plan-sheet");
  await page.getByLabel("Name of the step").fill("Choose resistors");
  await page.getByRole("button", { name: "Rename", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Choose resistors" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /^3\. Step number 3/ }).click();
  await page.getByRole("button", { name: "Take this step out" }).click();
  await expect(page.locator(".mr-skill-step")).toHaveCount(3);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await check(page, "plan");

  await page.getByRole("button", { name: "Write these 3 steps" }).click();
  await expect(page.getByText("Writing: Step number 1")).toBeVisible();
  await page.getByRole("button", { name: /^3\. Step number 4/ }).click();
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
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("1. Step number 1");
  await page.goto("/?lang=en#/");
  await expect(page.locator(".mr-card")).toHaveCount(5);
  await check(page, "home-app");
  await page.getByRole("link", { name: "Measure the world" }).click();
  await page.getByRole("button", { name: "Delete this roadmap" }).click();
  await expect(page.getByRole("button", { name: "Keep it" })).toBeFocused();
  await page.getByRole("button", { name: "Delete roadmap" }).click();
  await expect(page.locator(".mr-card")).toHaveCount(4);
  const kept = [...fake.store.keys()].filter((key) => !/^(speed|learner|habits) /.test(key));
  expect(kept).toEqual([]);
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
  await page.getByRole("link", { name: "Next: 2. Step number 2" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("2. Step number 2");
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

test("a roadmap that came with the app can be changed, and its original comes back", async ({
  page,
}) => {
  const { roadmap, steps } = await examples.piano();
  const [first] = roadmap.stages[0]!.stepIds;
  const fake = await core(page);
  await page.goto(`/?lang=en#/road/${roadmap.id}/${first}`);
  await page.getByRole("button", { name: "Change", exact: true }).click();
  await check(page, "example-lesson");
  // Looking at it saves nothing.
  expect([...fake.store.keys()].filter((k) => k.startsWith("project "))).toEqual([]);
  await page.getByRole("button", { name: "Make it simpler" }).click();
  await page.getByRole("button", { name: "Use the new version" }).click();
  await expect(page.getByText("1 earlier version")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`1. ${steps[first!]!.title}`);

  await page.getByRole("link", { name: "Back to the map" }).click();
  await expect(page.locator(".mr-skill-step")).toHaveCount(Object.keys(steps).length);
  await expect(page.getByText("Add steps", { exact: true })).toBeVisible();
  await check(page, "example-map");
  await page.goto("/?lang=en#/");
  // It took the place of the original, so nothing is there twice.
  await expect(page.locator(".mr-card")).toHaveCount(4);
  await page.goto(`/?lang=en#/road/${roadmap.id}`);
  await page.getByRole("button", { name: "Go back to the original" }).click();
  await page.getByRole("button", { name: "Delete my changes" }).click();
  await expect(page.locator(".mr-card")).toHaveCount(4);
  await page.goto(`/?lang=en#/road/${roadmap.id}/${first}`);
  await expect(page.getByText("1 earlier version")).toHaveCount(0);
});

test("the line says what is made now, what comes next, and what waits for the learner", async ({
  page,
}) => {
  const fake = await core(page);
  await ask(page);
  await page.getByRole("button", { name: "Plan my roadmap" }).click();
  // The plan waits for a yes, and the line says so.
  await page.getByRole("button", { name: "1 thing waits for you" }).click();
  const sheet = page.getByRole("dialog", { name: "What is being made" });
  await expect(sheet.getByText("Look over the plan and say yes")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  fake.settings.hold = /explanation/;
  await page.getByRole("button", { name: "Write these 4 steps" }).click();
  await page.getByRole("button", { name: "4 things in line" }).click();
  const now = sheet.locator("[aria-current=step]").first();
  const next = sheet.locator("[data-numbered] > li");
  await expect(now).toContainText("Write: Step number 1");
  await expect(sheet.getByText(/^alpha does one thing at a time/)).toBeVisible();
  await expect(next).toHaveCount(1);
  await expect(next).toContainText("Write 3 lessons");
  await page.keyboard.press("Escape");

  // A change that the learner waits for goes before the other lessons.
  const { roadmap } = await examples.piano();
  await page.goto(`/?lang=en#/road/${roadmap.id}/${roadmap.stages[0]!.stepIds[0]}`);
  await page.getByRole("button", { name: "Change", exact: true }).click();
  await page.getByRole("button", { name: "Make it simpler" }).click();
  await page.getByRole("button", { name: "See what is in line" }).click();
  await expect(next).toHaveCount(2);
  await expect(next.first()).toContainText("Rewrite: A map of the keys");
  await expect(next.first()).toContainText("Make it simpler");
  await expect(next.last()).toContainText("Write 3 lessons");
  await sheet.getByText("3 parts").click();
  await check(page, "queue");
  await next.first().getByRole("button", { name: "Leave it as it is" }).click();
  await expect(next).toHaveCount(1);
  await next.first().getByRole("button", { name: "Pause" }).click();
  await expect(sheet.getByText("Paused, and not finished")).toBeVisible();
  await expect(sheet.getByText("Nothing is being made at the moment.")).toBeVisible();
  await sheet.getByRole("button", { name: "Go on" }).click();
  await expect(now).toContainText("Write: Step number 1");
  fake.letGo();
  await expect(sheet.getByText("Nothing is being made at the moment.")).toBeVisible();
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
  await page.getByRole("button", { name: /^3\. Step number 3/ }).click();
  await expect(page.getByText("This is only the outline.")).toBeVisible();
  await page.getByRole("button", { name: "Start with this lesson" }).click();
  await expect(page.getByRole("button", { name: "Save as a file" })).toBeVisible();
  await page.getByRole("button", { name: /^3\. Step number 3/ }).click();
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

test("somebody with an own assistant needs no model at all", async ({ page }) => {
  const { settings } = await core(page, { models: [] });
  await ask(page);
  await page.getByRole("button", { name: "Use my own assistant, without a model" }).click();
  await expect(page.getByText("Suggested for this computer")).toHaveCount(0);
  await page.getByRole("button", { name: "Give it to my assistant" }).click();
  await expect(page.getByText("Plan my Mindroads roadmap.")).toBeVisible();
  const call = assistantOf(page, settings);
  expect(await call("list_requests", {})).toContain("request");
});

test("a new version comes by itself, and is used only after a yes", async ({ page }) => {
  const fake = await core(page, {
    newer: { version: "0.2.0", notes: "Lessons open faster." },
    hold: /update/,
  });
  await page.goto("/?lang=en#/updates");
  await expect(page.getByText("This is version 0.1.0.")).toBeVisible();
  await expect(page.getByRole("progressbar")).toBeVisible();
  await expect(page.getByRole("link", { name: "New version" })).toHaveCount(0);
  await check(page, "update-getting");
  fake.letGo();
  await page.goto("/?lang=en#/");
  await expect(page.getByRole("link", { name: "New version" })).toBeVisible();
  await check(page, "update-home");
  await page.getByRole("link", { name: "New version" }).click();
  await expect(page.getByText("Lessons open faster.")).toBeVisible();
  await check(page, "update-ready");
  expect(fake.settings.renewed).toBeUndefined();
  await page.getByRole("button", { name: "Update and open again" }).click();
  await expect.poll(() => fake.settings.renewed).toBe(1);
});

test("a new version that is not ours is refused, and looking can be turned off", async ({
  page,
}) => {
  const { settings } = await core(page, {
    newer: { version: "0.2.0", notes: "" },
    broken: true,
  });
  await page.goto("/?lang=en#/updates");
  await expect(page.getByText("The update did not work: the signature is wrong")).toBeVisible();
  await expect(page.getByRole("button", { name: "Update and open again" })).toHaveCount(0);
  await page.getByLabel("Look for new versions by itself").uncheck();
  delete settings.broken;
  await page.reload();
  await expect(page.getByRole("button", { name: "Look for a new version" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Version 0.2.0 is there" })).toHaveCount(0);
  await page.getByRole("button", { name: "Look for a new version" }).click();
  await expect(page.getByRole("button", { name: "Update and open again" })).toBeVisible();
});

test("a comment on the whole roadmap becomes new lessons or other ones, as the keeper says", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const { roadmap } = await examples.bread();
  const [first, second] = roadmap.stages.flatMap((s) => s.stepIds);
  const said = (id: string, body: string) => ({
    id,
    roadmap: roadmap.id,
    step: "",
    author: "Gus",
    body,
    date: "2026-12-30T10:00:00.000Z",
  });
  const { settings, store } = await core(page, {
    signedIn: true,
    wishes: [said("w1", "I miss rye bread."), said("w2", "Too long.")],
  });
  const project = () =>
    JSON.parse(store.get(`project ${roadmap.id}`) ?? "{}") as {
      wishes?: Record<string, { text: string }>;
      addition?: { wish: string } | null;
    };
  await page.goto(`/?lang=en#/road/${roadmap.id}/comments`);
  await expect(page.getByRole("heading", { name: "About the whole roadmap" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Change these lessons" })).toBeDisabled();
  await check(page, "wish-whole");
  // Some lessons, of the choice of the keeper.
  await page.getByRole("textbox", { name: "What to change" }).fill("Say it in fewer words.");
  await page.getByRole("checkbox").first().check();
  await page.getByRole("button", { name: "Change these lessons" }).click();
  await expect.poll(() => Object.keys(project().wishes ?? {})).toEqual([first]);
  expect(Object.keys(project().wishes ?? {})).not.toContain(second);
  await check(page, "wish-whole-started");
  // Still there after a restart, and it can become something else.
  await page.reload();
  await page.getByRole("button", { name: "Write it differently" }).click();
  await page.getByRole("radio", { name: /^Add lessons/ }).check();
  await expect(page.getByRole("button", { name: "Ask my own assistant" })).toHaveCount(0);
  await page.getByRole("textbox", { name: "What to change" }).fill("Add rye bread.");
  await page.getByRole("button", { name: "Propose lessons" }).click();
  await expect.poll(() => project().addition?.wish).toBe("Add rye bread.");
  await page.getByRole("button", { name: "It is done, tell the readers" }).click();
  await expect(page.getByText("No comment is waiting.")).toBeVisible();
  expect(settings.closed).toEqual(["w1 done", "w2 done"]);
});

test("a busy graphics card changes the suggestion", async ({ page }) => {
  await core(page, { models: [], card: 16 });
  await page.goto("/?lang=en#/models");
  await expect(page.getByText("Card X, 7 GB free of 16 GB")).toBeVisible();
  await expect(page.getByText(/writes better and fits too/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Which one to choose" })).toBeVisible();
  await expect(page.getByText(/^Choose it for exams/)).toBeVisible();
  await check(page, "models-card");
});

test("says what each model is good for where one is chosen", async ({ page }) => {
  await core(page, { models: ["gemma-4-e2b-it-q4_k_m.gguf", "gemma-4-12b-it-q4_k_m.gguf"] });
  await page.goto("/?lang=en#/new");
  await page.getByLabel("Model that writes it").selectOption({ label: "Gemma 4 E2B" });
  await expect(page.getByText(/Do not choose it for an exam/)).toBeVisible();
  await page.getByLabel("Model that writes it").selectOption({ label: "Gemma 4 12B" });
  await expect(page.getByText(/^Choose it for exams/)).toBeVisible();
  await check(page, "new-which-model");
});

test("without internet it says so, and goes on only when told", async ({ page }) => {
  const fake = await core(page, { offline: true });
  await ask(page);
  await page.getByRole("button", { name: "Plan my roadmap" }).click();
  await expect(page.getByRole("alert")).toContainText("No source could be read");
  await check(page, "offline");
  await page.getByRole("button", { name: "Go on without sources" }).click();
  await expect(page.getByRole("button", { name: "Write these 4 steps" })).toBeVisible();
  expect([...fake.store.keys()].filter((key) => key.startsWith("project "))).toHaveLength(1);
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
  await expect(page.getByText("Translated by an AI model")).toBeVisible();
  await page.locator(".mr-reading").getByRole("button", { name: "Explain this" }).first().hover();
  await expect(page.getByRole("tooltip")).toContainText("Translated from English by alpha");
  await page.keyboard.press("Escape");
  await check(page, "read-map");

  // The words around the lessons are in Swedish too, and not in the language of the app.
  await expect(page.locator(".mr-roadhead .mr-go")).toHaveText(/^Stårt: .* på$/);
  await page.locator(".mr-roadhead .mr-go").click();
  await expect(page.locator("article")).toHaveAttribute("lang", "sv");
  await expect(page.locator("article").getByText("Wårkåd åxåmplå på").first()).toBeVisible();
  await expect(page.locator("article").getByText("Worked example")).toHaveCount(0);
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
  await page.getByRole("button", { name: "Stårt thå tåst på" }).click();
  await expect(page.locator("article")).toHaveAttribute("lang", "sv");
});

test("an English lesson has English headings in a French app", async ({ page }) => {
  await core(page);
  await page.goto("/?lang=fr#/");
  await page.getByRole("link", { name: "Sensors and electronics" }).click();
  await expect(page.getByRole("heading", { name: "After this you can" })).toBeVisible();
  await page.getByRole("link", { name: /^Start: / }).click();
  const lesson = page.locator("article");
  await expect(lesson.getByText("Worked example").first()).toBeVisible();
  await expect(lesson).not.toContainText(/En bref|Exemple résolu|Entraînement/);
  // What belongs to the app stays in the language of the app.
  await expect(page.getByLabel("Lire en")).toBeVisible();
  await check(page, "french-app");
});

test("examples from before are checked when the learner asks", async ({ page }) => {
  const fake = await core(page);
  await page.goto("/?lang=en#/");
  await page.getByRole("link", { name: "Sensors and electronics" }).click();
  await page.getByText("Change all steps").click();
  await check(page, "examples-before");
  fake.settings.hold = /results/;
  await page.getByRole("button", { name: "Check the worked example" }).click();
  await expect(page.getByText(/worked example is still to be checked/)).toBeVisible();
  await page.getByText("Change all steps").click({ trial: true });
  await check(page, "examples-working");
  fake.letGo();
  await expect(page.getByText(/^Checked so far: 1 right, 0 corrected, 0 left out/)).toBeVisible();
  await expect(page.getByText(/still to be checked/)).toHaveCount(0);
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

test("a written roadmap follows the curriculum behind a link", async ({ page }) => {
  const fake = await core(page);
  const { roadmap, steps: lessons } = await examples.electronics();
  await page.goto(`/?lang=en#/road/${roadmap.id}`);
  const steps = page.locator(".mr-skill-step");
  const before = Object.keys(lessons).length;
  await page.getByText("Plan it again", { exact: true }).click();
  const box = page.getByLabel("What should it follow?");
  // A page that cannot be read is said at once, and nothing starts without it.
  await box.fill("Follow https://example.org/closed please");
  await expect(page.getByText("This site does not let programs read the page.")).toBeVisible();
  await page.getByRole("button", { name: "Make a new plan" }).click();
  await expect(page.getByRole("button", { name: "Go on without this page" })).toBeVisible();
  await check(page, "replan-closed");
  await box.fill("Follow https://example.org/course, please");
  await expect(page.getByText("Sensorer och elektronik")).toBeVisible();
  await expect(page.getByText("This site does not let programs read the page.")).toHaveCount(0);
  await page.getByText("See what was read").click();
  await expect(page.getByText("analysera nät med Ohms och Kirchhoffs lagar")).toBeVisible();
  await check(page, "replan-read");

  fake.settings.hold = /isPlan/;
  await page.getByRole("button", { name: "Make a new plan" }).click();
  await expect(
    page.locator(`[data-tool="replan"]`).getByText("Reading what you gave"),
  ).toBeVisible();
  fake.letGo();
  await expect(page.getByText("This is the new plan. Nothing has changed yet.")).toBeVisible();
  await expect(page.getByText("1 point of the course plan has no step.")).toBeVisible();
  await expect(steps).toHaveCount(before);
  await check(page, "replan-ready");

  await page.getByRole("button", { name: "Keep the lesson Temperature with a thermistor" }).click();
  await expect(page.getByText("9 lessons are left out")).toBeVisible();
  await page.getByRole("button", { name: "Use this plan and write 4 lessons" }).click();
  await expect(steps).toHaveCount(5);
  await expect(page.getByRole("button", { name: "Save as a file" })).toBeVisible();
  await expect(page.locator('[data-state="waiting"]')).toHaveCount(0);
  await page.getByText("Plan it again", { exact: true }).click();
  await expect(
    page.locator(`[data-tool="replan"]`).getByText("2 points to learn were found in it"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Bring back the plan from before" }).click();
  await expect(steps).toHaveCount(before);
});

test("a long pasted curriculum becomes something to work from", async ({ page }) => {
  await core(page);
  await page.goto("/?lang=en#/");
  // A link in the topic is moved to where it is read.
  await page.getByLabel("What do you want to learn?").fill("Sensors https://example.org/course");
  await page.getByRole("button", { name: "Make a roadmap" }).click();
  await expect(page.getByLabel("Topic", { exact: true })).toHaveValue("Sensors");
  await expect(page.getByText("Sensorer och elektronik")).toBeVisible();
  const box = page.getByLabel(/^What do you want to do with it/);
  await expect(box).toHaveValue("https://example.org/course");
  await box.evaluate((node) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData(
      "text/plain",
      `My own notes\n${"About Kirchhoff and more. ".repeat(200)}`,
    );
    node.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }),
    );
  });
  await expect(page.getByText("Your text, 803 words.")).toBeVisible();
  await expect(box).toHaveValue("https://example.org/course");
  await check(page, "new-given");
  await page.getByRole("button", { name: "Take out My own notes" }).click();
  await expect(page.getByText("Your text, 803 words.")).toHaveCount(0);
  await page.getByRole("button", { name: "Plan my roadmap" }).click();
  await expect(page.getByRole("button", { name: "Write these 4 steps" })).toBeVisible();
  await page.getByText("Change all steps").click();
  await expect(page.getByText("2 points to learn were found in it")).toBeVisible();
});

test("old exams behind a link and from the computer shape the plan", async ({ page }) => {
  await core(page);
  await page.goto("/?lang=en#/new");
  await page.getByLabel("Topic", { exact: true }).fill("Sensors");
  const box = page.getByLabel(/^What do you want to do with it/);
  await box.fill("Prepare me for https://example.org/exams please");
  const files = page.getByRole("group", { name: "This page links to 14 files" });
  await expect(files.getByRole("checkbox", { checked: true })).toHaveCount(6);
  await expect(files).toContainText("6 are chosen and will be read too.");
  for (const n of [2, 3, 4, 5]) await files.getByRole("checkbox").nth(n).uncheck();
  await page.locator("input[type=file]").setInputFiles([
    { name: "my exam.txt", mimeType: "text/plain", buffer: Buffer.from(EXAM) },
    { name: "scan.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 broken") },
  ]);
  await expect(page.getByText("my exam.txt")).toBeVisible();
  await expect(page.getByText("The app cannot read this.")).toBeVisible();
  await check(page, "new-files");
  await page.getByRole("button", { name: "Go on without this file" }).click();

  // One of the files is gone from the site. Nothing starts until the learner knows.
  await page.getByRole("button", { name: "Plan my roadmap" }).click();
  await expect(page.getByText("https://example.org/files/paper-1.pdf")).toBeVisible();
  await page.getByRole("button", { name: "Go on without this page" }).click();
  await expect(files.getByRole("checkbox", { checked: true })).toHaveCount(1);
  await page.getByRole("button", { name: "Plan my roadmap" }).click();
  await expect(page.getByRole("button", { name: "Write these 4 steps" })).toBeVisible();
  await page.getByText("Change all steps").click();
  await expect(page.getByText("3 exam questions were found in it").first()).toBeVisible();
  await page.getByText("What the exams ask for").click();
  await expect(page.getByText(/^Circuits, Dividers: how a q\d divider works/)).toBeVisible();
  await check(page, "exam-points");
});

test("what the learner said about the lessons stands with the plan", async ({ page }) => {
  await core(page);
  await page.goto("/?lang=en#/new");
  await page.getByLabel("Topic", { exact: true }).fill("Sensors");
  await page
    .getByLabel(/^What do you want to do with it/)
    .fill("I need this for work. In each lesson use cartoons and start with a joke.");
  await page.getByRole("button", { name: "Plan my roadmap" }).click();
  const rules = page.getByRole("region", { name: "Every lesson will follow this" });
  await expect(rules.getByRole("listitem")).toHaveCount(2);
  await rules.getByRole("button", { name: "Take out start with a joke" }).click();
  await expect(rules.getByRole("listitem")).toHaveCount(1);
  await rules.getByRole("button", { name: "Change: use cartoons" }).click();
  const box = rules.getByLabel("What every lesson should follow");
  await expect(box).toBeFocused();
  await box.fill("use drawings of cats");
  await check(page, "plan-rules");
  await rules.getByRole("button", { name: "Save" }).click();
  await expect(rules.getByText("use drawings of cats")).toBeVisible();
  // Still there after the app was closed, and once the lessons are written.
  await page.reload();
  await expect(rules.getByText("use drawings of cats")).toBeVisible();
  await page.getByRole("button", { name: "Write these 4 steps" }).click();
  await page.getByText("Change all steps").click();
  await expect(page.getByText("Every new version follows this")).toBeVisible();
  await expect(page.getByText("use drawings of cats")).toBeVisible();
});

test("a click on a word shows it in a language the learner knows", async ({ page }) => {
  const fake = await core(page);
  await page.goto("/?lang=en#/");
  await page.getByRole("link", { name: "Sensors and electronics" }).click();
  await page.getByLabel("Click a word to see it in").selectOption("fr");
  await page.locator(".mr-reading").getByRole("button", { name: "Explain this" }).hover();
  await expect(page.getByRole("tooltip")).toContainText("Click a word in a lesson");
  await page.keyboard.press("Escape");
  await check(page, "click-map");
  await page.getByRole("link", { name: /^Start: / }).click();
  const box = page.getByRole("dialog");
  /** Clicks the middle of the first place of a word in the lesson. */
  const click = async (word: string) => {
    const at = await page.evaluate((word) => {
      for (const p of document.querySelectorAll("article.mr-step .mr-prose p")) {
        const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const from = node.textContent!.search(new RegExp(`\\b${word}\\b`));
          if (from < 0) continue;
          p.scrollIntoView({ block: "center" });
          const range = document.createRange();
          range.setStart(node, from);
          range.setEnd(node, from + word.length);
          const r = range.getBoundingClientRect();
          return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        }
      }
      return null;
    }, word);
    expect(at, word).not.toBeNull();
    await page.mouse.click(at!.x, at!.y);
  };
  // Reading all of them does not wait for the page, so the first one is awaited.
  await expect(page.locator("article.mr-step .mr-prose p").first()).toHaveText(/\b[a-z]{7,}\b/);
  const words = await page.locator("article.mr-step .mr-prose p").allTextContents();
  // The stand-in for the model prepares the first five long words.
  const long = words.join(" ").match(/\b[a-z]{7,}\b/g)![0];
  await expect(async () => {
    await click(long);
    await expect(box.getByText(`mot ${long.toUpperCase()}`)).toBeVisible({ timeout: 500 });
  }).toPass();
  await expect(box.getByText(/^Prepared for this lesson/)).toBeVisible();
  await check(page, "click-prepared");
  await page.setViewportSize({ width: 1000, height: 900 });
  await page.keyboard.press("Escape");
  await expect(box).toHaveCount(0);
  // A word that was not prepared comes from the dictionary, and the model can say more.
  await click("the");
  await expect(box.getByText("le; la")).toBeVisible();
  await expect(box.getByRole("link", { name: "See the page there" })).toHaveAttribute(
    "href",
    "https://en.wiktionary.org/wiki/the",
  );
  await box.getByRole("button", { name: "Explain it in this sentence" }).click();
  await expect(box.getByText("mot du modèle")).toBeVisible();
  await expect(box.getByText("une petite explication")).toBeVisible();
  // A selection is translated as a whole, as soon as the mouse lets go.
  const drag = await page.evaluate(() => {
    const p = document.querySelector("article.mr-step .mr-prose p")!;
    p.scrollIntoView({ block: "center" });
    const range = document.createRange();
    range.selectNodeContents(p);
    const all = [...range.getClientRects()];
    const [a, b] = [all[0]!, all.at(-1)!];
    return [a.left + 1, a.top + a.height / 2, b.right - 1, b.top + b.height / 2] as const;
  });
  await page.keyboard.press("Escape");
  await page.mouse.move(drag[0], drag[1]);
  await page.mouse.down();
  await page.mouse.move(drag[2], drag[3], { steps: 5 });
  await page.mouse.up();
  await expect(box.getByText("Une phrase entière.")).toBeVisible();
  await check(page, "click-sentence");
  await page.setViewportSize({ width: 1000, height: 900 });
  await page.evaluate(() => getSelection()!.removeAllRanges());
  // Written instead of clicked, unknown to the dictionaries, so the model is asked by itself.
  await page.getByLabel("Or write a word").fill("zzyzx");
  await page.getByRole("button", { name: "Look it up" }).click();
  await expect(box.getByText("mot du modèle")).toBeVisible();
  // The language is changed in the box, and stays after the app was closed.
  await box.getByLabel("In", { exact: true }).selectOption("es");
  await page.reload();
  await expect(page.getByLabel("Click a word to see it in")).toHaveValue("es");
  await page.getByLabel("Click a word to see it in").selectOption("fr");
  fake.settings.offline = true;
  await click("the");
  await expect(box.getByText("mot du modèle")).toBeVisible();
  // Off is off, and a test never helps.
  await page.getByLabel("Click a word to see it in").selectOption("");
  await click("the");
  await expect(box).toHaveCount(0);
});

test("on a phone a tap shows a word, and a selection waits for the button", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 740 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await core(page);
  await page.goto("/?lang=en#/");
  await page.getByRole("link", { name: "Sensors and electronics" }).tap();
  await page.getByLabel("Click a word to see it in").selectOption("fr");
  await page.getByRole("link", { name: /^Start: / }).tap();
  const box = page.getByRole("dialog");
  const text = page.locator("article.mr-step .mr-prose p").first();
  await expect(text).toBeVisible();
  // At the lower edge, where the sheet opens.
  const at = await text.evaluate((p) => {
    p.scrollIntoView({ block: "end" });
    const range = document.createRange();
    const node = document.createTreeWalker(p, NodeFilter.SHOW_TEXT).nextNode()!;
    range.setStart(node, 0);
    range.setEnd(node, 2);
    const r = range.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  await page.touchscreen.tap(at.x, at.y);
  await expect(box).toBeVisible();
  const sheet = (await box.boundingBox())!;
  expect(Math.round(sheet.y + sheet.height)).toBe(740);
  expect(Math.round(sheet.width)).toBe(360);
  await expect(box.getByText("mot du modèle").or(box.getByRole("link"))).toBeVisible();
  // The answer made the sheet higher, and the word is still above it.
  await expect(async () => {
    const line = await text.evaluate((p) => {
      const range = document.createRange();
      range.setStart(p, 0);
      range.setEnd(document.createTreeWalker(p, NodeFilter.SHOW_TEXT).nextNode()!, 2);
      return range.getBoundingClientRect().bottom;
    });
    expect(line).toBeLessThan((await box.boundingBox())!.y);
  }).toPass({ timeout: 5000 });
  if (process.env["SHOTS"]) await page.screenshot({ path: `${process.env["SHOTS"]}/tap.png` });
  await page.getByRole("button", { name: "Close" }).tap();
  await expect(box).toHaveCount(0);
  // The handles of a phone cannot be moved here, so the selection is made in the page.
  await text.evaluate((p) => getSelection()!.selectAllChildren(p));
  await expect(page.getByRole("button", { name: "Translate", exact: true })).toBeVisible();
  await expect(box).toHaveCount(0);
  await page.getByRole("button", { name: "Translate", exact: true }).tap();
  await expect(box.getByText("Une phrase entière.")).toBeVisible();
  if (process.env["SHOTS"]) await page.screenshot({ path: `${process.env["SHOTS"]}/phone.png` });
  await context.close();
});

test("the model compares an explanation with its points, and the learner has the last word", async ({
  page,
}) => {
  const fake = await core(page);
  await ask(page);
  await page.getByRole("button", { name: "Plan my roadmap" }).click();
  await page.getByRole("button", { name: "Write these 4 steps" }).click();
  await expect(page.getByRole("button", { name: "Save as a file" })).toBeVisible();
  // One of the ways to change a roadmap is open at a time.
  const tool = (name: string) => page.getByRole("button", { name, exact: true });
  await tool("Change all steps").click();
  await tool("Add steps").click();
  await expect(tool("Change all steps")).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByLabel("What is missing?")).toBeVisible();
  await expect(page.getByLabel("What should be different in every step?")).toBeHidden();
  await tool("Add steps").click();
  await expect(page.getByLabel("What is missing?")).toBeHidden();

  await page.getByRole("link", { name: /^Start: / }).click();
  await page.getByRole("button", { name: "Start the test" }).click();
  const text = page.getByLabel("Your explanation, in any language");
  await expect(async () => {
    if (!(await text.isVisible()))
      await page.getByRole("button", { name: "Skip this question" }).click({ timeout: 500 });
    await expect(text).toBeVisible({ timeout: 200 });
  }).toPass();
  // The points stay closed until the learner has tried.
  await expect(page.getByText("Compare with these points")).toHaveCount(0);
  await text.fill("Only the ratio counts and nothing else.");
  fake.settings.hold = /mistakes/;
  await page.getByRole("button", { name: "Compare it" }).click();
  await expect(page.getByText("The model is reading your explanation.")).toBeVisible();
  fake.letGo();
  await expect(page.getByText("Missing:")).toBeVisible();
  await expect(page.getByText("Something else does matter.")).toBeVisible();
  await check(page, "explain-missing");
  await text.fill("The ratio of both resistors counts.");
  await page.getByRole("button", { name: "Compare it" }).click();
  await expect(page.getByText("Everything is there.")).toBeVisible();
  await page.getByRole("button", { name: "I had it" }).click();
  await page.getByRole("button", { name: /^(Next question|See the result)$/ }).click();
});

test("a long pasted request is still the request, and its link is read", async ({
  page,
  context,
}) => {
  const fake = await core(page);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/?lang=en#/new");
  await page.getByLabel("Topic", { exact: true }).fill("Sensors");
  const box = page.getByLabel(/^What do you want to do with it/);
  const request = `Build it from the old exams on https://example.org/exams please.\n\n${"I have forgotten a lot. ".repeat(50)}\n\nIn each lesson use cartoons and start with a joke.`;
  expect(request.length).toBeGreaterThan(1200);
  await page.evaluate((text) => navigator.clipboard.writeText(text), request);
  await box.focus();
  await page.keyboard.press("ControlOrMeta+v");
  await expect(box).toHaveValue(request);
  await expect(page.getByText(/^Your text,/)).toHaveCount(0);
  const files = page.getByRole("group", { name: "This page links to 14 files" });
  await expect(files.getByRole("checkbox", { checked: true })).toHaveCount(6);
  await page.getByRole("button", { name: "Plan my roadmap" }).click();
  // One of the files is gone from the site.
  await page.getByRole("button", { name: "Go on without this page" }).click();
  await page.getByRole("button", { name: "Plan my roadmap" }).click();
  const rules = page.getByRole("region", { name: "Every lesson will follow this" });
  await expect(rules.getByRole("listitem")).toHaveCount(2, { timeout: 20_000 });
  const saved = [...fake.store].find(([key]) => key.startsWith("project "))![1];
  const made = JSON.parse(saved) as { materials: { url?: string }[] };
  expect(made.materials.filter((m) => m.url?.endsWith(".pdf")).length).toBeGreaterThan(2);
});

test("old exams are added to a roadmap, sat with a clock, and marked with the official answers", async ({
  page,
}) => {
  await core(page);
  await ask(page);
  await page.getByRole("button", { name: "Plan my roadmap" }).click();
  await page.getByRole("button", { name: "Write these 4 steps" }).click();
  await expect(page.getByRole("button", { name: "Save as a file" })).toBeVisible();
  await page.locator(".mr-examcard a").click();

  // Help stays behind its button until somebody asks for it.
  const help = page.getByRole("button", { name: "Explain this" }).first();
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await help.hover();
  await expect(page.getByRole("tooltip")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await help.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("tooltip")).toBeVisible();
  await page.mouse.click(2, 400);
  await expect(page.getByRole("tooltip")).toHaveCount(0);

  const paper = [1, 2, 3, 4]
    .map(
      (n) =>
        `${n} The divider number ${n} is loaded by a second resistor.\nWhat happens to the voltage?\nIt rises\n✔ It drops\nIt stays the same`,
    )
    .join("\n");
  await page.locator("input[type=file]").setInputFiles({
    name: "Spring exam.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(paper),
  });
  await expect(page.getByText("Spring exam.txt")).toBeVisible();
  await page.getByRole("button", { name: "Add these" }).click();
  await expect(page.locator(".mr-exams").getByText(/4 questions/)).toBeVisible();
  await check(page, "exam-choose");
  await page.reload();

  await page.getByRole("button", { name: "Start Spring exam" }).click();
  await expect(page.getByRole("heading", { name: "Question 1 of 4" })).toBeVisible();
  await expect(page.getByRole("timer")).toBeVisible();
  await page.getByRole("radio", { name: "It drops" }).check();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("radio", { name: "It rises" }).check();
  await page.locator(".mr-examall summary").click();
  await check(page, "exam-sit");

  // It goes on where it was, also after the app was closed.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Question 2 of 4" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "It rises" })).toBeChecked();
  await page.getByRole("button", { name: "Hand in", exact: true }).click();
  await page.locator(".mr-sure button").first().click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("1 of 4");
  await expect(page.locator(".mr-examwrong > li")).toHaveCount(3);
  await expect(page.locator(".mr-examwrong")).toContainText("It drops");
  await check(page, "exam-result");
});

test("the assistant puts exam questions under a lesson, and the official answer follows", async ({
  page,
}) => {
  const { settings } = await core(page);
  const { roadmap } = await examples.bread();
  await page.goto(`/?lang=en#/road/${roadmap.id}/exam`);
  const paper = [1, 2, 3, 4]
    .map(
      (n) =>
        `${n} The dough number ${n} rests for an hour in the kitchen.\nWhat happens to it?\nIt shrinks\n✔ It rises\nIt stays the same`,
    )
    .join("\n");
  await page.locator("input[type=file]").setInputFiles({
    name: "Baker exam.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(paper),
  });
  await page.getByRole("button", { name: "Add these" }).click();
  await check(page, "sort-ask");
  await page.getByRole("button", { name: "Use my own assistant" }).click();
  await expect(page.getByRole("button", { name: "Stop for now" })).toBeVisible();

  const call = assistantOf(page, settings);
  const request = roadmap.id;
  expect(await call("list_requests", {})).toContain('"questionsToSort":4');
  expect(await call("get_sorting_guide", { request })).toContain("1. ");
  const { questions } = JSON.parse(await call("read_questions", { request })) as {
    questions: { question: string }[];
  };
  const homes = questions.map(({ question }, i) => ({
    question,
    lessons: i < 2 ? [1] : [],
    ...(i === 0 ? { doubt: "It depends on the yeast." } : {}),
  }));
  const saved = await call("save_homes", { request, sortedBy: "Claude Test", homes });
  expect(saved).toContain("All done");
  await expect(page.getByText("All 4 questions have been sorted.")).toBeVisible();
  await page.getByText("Official answers to ask an expert about (1)").click();
  await expect(page.getByText("It depends on the yeast.")).toBeVisible();
  await check(page, "sort-done");

  const lesson = `/?lang=en#/road/${roadmap.id}/`;
  await page.goto(lesson + roadmap.stages[0]!.stepIds[1]!);
  await expect(page.locator(".mr-onward")).toBeVisible();
  await expect(page.getByText("Questions from real exams")).toHaveCount(0);
  await page.goto(lesson + roadmap.stages[0]!.stepIds[0]!);
  // Also after the app was closed.
  await page.reload();
  await expect(page.getByText("2 questions about this lesson.")).toBeVisible();
  await check(page, "lesson-exam-card");
  await page.getByRole("button", { name: "Try them" }).click();
  await expect(page.getByRole("heading", { name: "Question 1 of 2" })).toBeVisible();
  await expect(page.getByText("Official answer: It rises")).toHaveCount(0);
  await page.getByRole("radio", { name: "It rises" }).check();
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByText("Official answer: It rises")).toBeVisible();
  await expect(page.getByText("Claude Test has a doubt")).toBeVisible();
  await check(page, "lesson-exam");
  await page.getByRole("button", { name: "Next question" }).click();
  await page.getByRole("radio", { name: "It shrinks" }).check();
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByText("Not right.")).toBeVisible();
  await page.getByRole("button", { name: "Back to the lesson" }).last().click();
  await expect(page.getByText("You had 1 right.")).toBeVisible();
  // These answers are no mock exam.
  await page.goto(`/?lang=en#/road/${roadmap.id}/exam`);
  await expect(page.getByText("Whole papers")).toBeVisible();
  await expect(page.getByText("Your results")).toHaveCount(0);
});

test("old exams follow their roadmap online, without what the learner answered", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const { settings } = await core(page, { signedIn: true, old: 1 });
  const { roadmap } = await examples.bread();
  await page.goto(`/?lang=en#/road/${roadmap.id}/exam`);
  await page.locator("input[type=file]").setInputFiles({
    name: "Baker exam.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      [1, 2, 3]
        .map(
          (n) =>
            `${n} The dough number ${n} rests for an hour in the kitchen.\nWhat happens to it?\nIt shrinks\n✔ It rises\nIt stays the same`,
        )
        .join("\n"),
    ),
  });
  await page.getByRole("button", { name: "Add these" }).click();
  await page.getByRole("button", { name: "Put them under my lessons" }).click();
  await expect(page.getByText("All 3 questions have been sorted.")).toBeVisible();
  expect(settings.exams ?? []).toHaveLength(0);
  await page.clock.install();
  await page.goto("/?lang=en#/account");
  await page.getByRole("button", { name: "Yes, keep them online" }).click();
  // The site is still the old one. The app says so, and tries again without a restart.
  await expect(page.getByText(/status 403/)).toBeVisible({ timeout: 20_000 });
  expect(settings.exams ?? []).toHaveLength(0);
  await page.clock.runFor(150_000);
  await expect.poll(() => settings.exams?.length ?? 0, { timeout: 40_000 }).toBe(1);
  await expect(page.getByText(/status 403/)).toHaveCount(0);
  const { exams } = await readExams(new Uint8Array(settings.exams![0]!));
  expect(exams.roadmap).toBe(roadmap.id);
  expect(exams.papers[0]?.questions.map((q) => q.right)).toEqual([[1], [1], [1]]);
  expect(exams.papers[0]?.questions[0]?.lessons).toEqual([roadmap.stages[0]!.stepIds[0]!]);
  // The same again is not sent again.
  await page.reload();
  await page.clock.runFor(30_000);
  expect(settings.exams).toHaveLength(1);
});

test("the keeper edits a comment of a reader, and the model changes the lesson after it", async ({
  page,
}) => {
  const { roadmap } = await examples.bread();
  const step = roadmap.stages[0]!.stepIds[0]!;
  const said = (id: string, author: string, body: string) => ({
    id,
    roadmap: roadmap.id,
    step,
    author,
    body,
    date: "2026-12-30T10:00:00.000Z",
  });
  const { settings, store } = await core(page, {
    signedIn: true,
    wishes: [said("w1", "Gus", "How warm should it be?"), said("w2", "Lee", "I like it blue.")],
  });
  await page.goto(`/?lang=en#/road/${roadmap.id}`);
  await expect(page.getByText("2 comments wait for you.")).toBeVisible();
  await page.getByRole("link", { name: "Read them" }).click();
  await check(page, "wishes");
  await page.getByRole("button", { name: "Leave the lesson as it is, comment of Lee" }).click();
  await expect(page.getByText("I like it blue.", { exact: true })).toHaveCount(0);
  expect(settings.closed).toEqual(["w2 declined"]);
  await page.getByLabel("What to change in this lesson").fill("Say how warm, in degrees.");
  await page.getByRole("button", { name: "Change the lesson" }).click();
  await expect(page.getByText("Say how warm, in degrees.")).toBeVisible();
  await expect
    .poll(() => store.get(`project ${roadmap.id}`) ?? "")
    .toContain("Say how warm, in degrees.");
  await check(page, "wishes-started");
  await page.getByRole("link", { name: "Open the lesson" }).click();
  await page.getByRole("button", { name: "Use the new version" }).click();
  await page.goto(`/?lang=en#/road/${roadmap.id}/comments`);
  await page.getByRole("button", { name: "It is done, tell the readers" }).click();
  await expect(page.getByText("No comment is waiting.")).toBeVisible();
  expect(settings.closed).toEqual(["w2 declined", "w1 done"]);
});

test("the free model puts exam questions under the lessons, and goes on after a stop", async ({
  page,
}) => {
  const { settings, letGo, store } = await core(page);
  const { roadmap } = await examples.bread();
  await page.goto(`/?lang=en#/road/${roadmap.id}/exam`);
  const paper = Array.from(
    { length: 12 },
    (_, i) =>
      `${i + 1} The dough number ${i + 1} rests for an hour in the kitchen.\nWhat happens to it?\nIt shrinks\n✔ It rises\nIt stays the same`,
  ).join("\n");
  await page.locator("input[type=file]").setInputFiles({
    name: "Baker exam.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(paper),
  });
  await page.getByRole("button", { name: "Add these" }).click();
  settings.hold = /question1/;
  await page.getByRole("button", { name: "Put them under my lessons" }).click();
  await expect(page.getByText("The model is sorting now.")).toBeVisible();
  await check(page, "sort-model");
  await page
    .getByRole("button", { name: /^1 thing/ })
    .or(page.locator(".mr-queue-open"))
    .first()
    .click();
  await expect(page.getByRole("dialog").getByText("Put exam questions under")).toBeVisible();
  await check(page, "sort-queue");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Stop for now" }).click();
  delete settings.hold;
  letGo();
  await expect(page.getByRole("button", { name: /^(Go on|Put them)/ })).toBeVisible();
  await page.getByRole("button", { name: /^(Go on|Put them)/ }).click();
  await expect(page.getByText("All 12 questions have been sorted.")).toBeVisible();
  expect([...store.keys()].some((key) => key.startsWith("sorting "))).toBe(true);
  await page.goto(`/?lang=en#/road/${roadmap.id}/${roadmap.stages[0]!.stepIds[0]!}`);
  // Two batches, with three in the first lesson each.
  await expect(page.getByText("6 questions about this lesson.")).toBeVisible();
});

test("a list of links adds many papers, and a question shows its picture", async ({ page }) => {
  const app = await core(page);
  await ask(page);
  await page.getByRole("button", { name: "Plan my roadmap" }).click();
  // Before any lesson is written.
  await page.locator(".mr-examcard a").click();
  const list = [0, 2, 3, 4]
    .map((n) => `2026-0${n + 1} Part ${n}: https://example.org/files/curves-${n}.pdf`)
    .join("\n");
  await page.getByLabel("Files, or links to them").evaluate((box, text) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", text);
    box.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }),
    );
  }, list);
  await expect(page.getByText("4 of 4 files are read")).toBeVisible();
  await page.getByRole("button", { name: "Add these" }).click();
  await expect(page.locator(".mr-exams > li")).toHaveCount(4);
  await expect(page.getByText(/Fetching the pictures/)).toHaveCount(0);
  await expect
    .poll(() => [...app.store.keys()].filter((x) => x.startsWith("pictures ")).length)
    .toBe(4);
  await check(page, "exam-many");
  await page.reload();
  await page.getByRole("button", { name: "Start 2026-01 Part 0" }).click();
  await expect(page.getByRole("img", { name: "Picture 1 of 1 from the paper" })).toBeVisible();
  await check(page, "exam-picture");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("heading", { name: "Question 2 of 3" })).toBeVisible();
  await expect(page.locator(".mr-examimages")).toHaveCount(0);
});

test("a list of corrections sends its lessons back, and stays with them", async ({ page }) => {
  await core(page);
  await ask(page);
  await page.getByRole("button", { name: "Plan my roadmap" }).click();
  await page.getByRole("button", { name: "Write these 4 steps" }).click();
  await expect(page.getByRole("button", { name: "Save as a file" })).toBeVisible();
  await page.getByRole("button", { name: "Change all steps" }).click();
  await page
    .getByLabel("What should be different in every step?")
    .fill("Lesson 1: The voltage drops.\nLesson 3: The current stays the same.");
  await expect(page.getByText(/list of corrections for 2 lessons/)).toBeVisible();
  await check(page, "corrections-found");
  await page.getByRole("button", { name: "Correct these 2 lessons" }).click();
  await expect(page.getByText("2 lessons were corrected")).toBeVisible();
  await page.getByText("2 lessons were corrected").click();
  await expect(page.locator(".mr-correction").first()).toContainText("The voltage drops.");
  await check(page, "corrections-kept");
});
