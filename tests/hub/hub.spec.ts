import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  newId,
  pictureName,
  writeExams,
  writeRoadmapFile,
  type Content,
} from "../../packages/format/src/index.ts";
import { edit, makeContent, makeStep, textBlock } from "../../packages/format/src/testing.ts";
import { examples } from "../../apps/desktop/src/examples/index.ts";

const shots = process.env["SHOTS"];
const WIDTHS = [320, 360, 768, 1024, 1440, 1920];

/** No page may be wider than the screen or break the rules for accessibility, at any size. */
const look = async (page: Page, name: string) => {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      const wide = await page.evaluate(
        (most) =>
          document.documentElement.scrollWidth <= most
            ? []
            : [
                String(document.documentElement.scrollWidth),
                ...[...document.querySelectorAll("body *")]
                  .filter((e) => e.getBoundingClientRect().right > most)
                  .map((e) => e.outerHTML.slice(0, 120)),
              ],
        width,
      );
      expect(wide, `${name} at ${width}`).toEqual([]);
      if (shots)
        await page.screenshot({
          path: `${shots}/hub-${name}-${colorScheme}-${width}.png`,
          fullPage: true,
        });
    }
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(
      violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`),
      `${name} ${colorScheme}`,
    ).toEqual([]);
  }
};
/** What the browser complains about, such as a script that the policy of the page refuses. */
const listen = (page: Page) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(m.text());
  });
  return problems;
};

const mailbox = fileURLToPath(new URL("../../.cache/hub-test/mail.txt", import.meta.url));
const signIn = async (page: Page, email: string) => {
  // As if everybody sat at another computer: one address may ask for a few links a minute.
  const from = `203.0.113.${Math.floor(Math.random() * 250) + 1}`;
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": from });
  await page.goto("/sign-in");
  await page.getByLabel("Your email address").fill(email);
  await page.getByLabel("I am at least 16").check();
  await page.getByRole("button", { name: "Send me the link" }).click();
  await expect(page.getByRole("heading", { name: "Look in your mail" })).toBeVisible();
  const mail = await readFile(mailbox, "utf8");
  const link = mail
    .split("\n")
    .filter((l) => l.startsWith(`${email} `))
    .at(-1)!
    .split(" ")[1]!;
  await page.goto(link);
  await page.getByRole("button", { name: "Sign in now" }).click();
  await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
  return link;
};
const choose = async (page: Page, content: Content) =>
  page.getByLabel("The file of the roadmap").setInputFiles({
    name: "road.mindroad",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(await writeRoadmapFile(content)),
  });

test("from an empty account to a shared roadmap, a second version, and nothing left", async ({
  page,
  browser,
}) => {
  const problems = listen(page);
  const content = await examples.piano();
  const { title } = content.roadmap;
  const link = await signIn(page, "ada@example.org");
  await look(page, "account");

  await page.getByRole("link", { name: "Share a roadmap" }).click();
  await choose(page, content);
  await expect(page.getByRole("heading", { name: "This becomes public" })).toBeVisible();
  await expect(page.getByText("never public: your progress")).toBeVisible();
  await look(page, "share");
  await page.getByLabel("Your name on the hub").fill("Ada");
  await page.getByLabel("I may share this content").check();
  await page.getByRole("button", { name: "Share with everybody" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  const road = page.url();

  await page.goto("/share");
  await choose(page, await edit(content, (c) => void (c.roadmap.title = "Piano, again")));
  await page.getByLabel("What is new in this version?").fill("A better title");
  await page.getByLabel("I may share this content").check();
  await page.getByRole("button", { name: "Share with everybody" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Piano, again");
  await expect(page.getByText("A better title")).toBeVisible();

  // Somebody without an account reads the earlier version, and cannot take it down.
  const other = await (await browser.newContext()).newPage();
  await other.goto(road);
  await other.getByRole("link", { name: "Version 1" }).click();
  await expect(other.getByRole("heading", { level: 1 })).toHaveText(title);
  await expect(other.getByText("which is not the newest")).toBeVisible();
  await expect(other.getByText("Take it down")).toHaveCount(0);
  // The link was used up.
  await other.goto(link);
  await other.getByRole("button", { name: "Sign in now" }).click();
  await expect(other.getByText("already used or is too old")).toBeVisible();

  await page.getByText("Take it down").click();
  await page.getByRole("button", { name: "Take this roadmap down" }).click();
  await expect(page.getByText("You have not shared a roadmap yet.")).toBeVisible();
  expect((await other.goto(road))?.status()).toBe(404);
  await expect(other.getByRole("heading", { name: "There is nothing here" })).toBeVisible();

  const known = await page.request.get("/account/data");
  expect(JSON.stringify(await known.json())).toContain("ada@example.org");
  await page.getByText("Delete your account").click();
  await page.getByLabel("Yes, delete my account").check();
  await page.getByRole("button", { name: "Delete the account" }).click();
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
  await page.goto("/account");
  await expect(page).toHaveURL(/sign-in/);
  expect(problems).toEqual([]);
});

test("reading, a test and progress, without an account", async ({ page, browser }) => {
  const keeper = await (await browser.newContext()).newPage();
  const content = await examples.electronics();
  await signIn(keeper, "grace@example.org");
  await keeper.goto("/share");
  await choose(keeper, content);
  await keeper.getByLabel("Your name on the hub").fill("Grace");
  await keeper.getByLabel("I may share this content").check();
  await keeper.getByRole("button", { name: "Share with everybody" }).click();
  await expect(keeper.getByRole("heading", { level: 1 })).toHaveText(content.roadmap.title);

  const problems = listen(page);
  const sent: string[] = [];
  page.on("request", (r) => {
    if (r.method() !== "GET") sent.push(`${r.method()} ${r.url()}`);
    if (!/^(http:\/\/localhost:4181|data:|blob:)/.test(r.url())) sent.push(r.url());
  });
  await page.goto("/");
  await expect(page.getByRole("link", { name: content.roadmap.title })).toBeVisible();
  await look(page, "home");
  await page.getByLabel("What do you want to learn?").fill(content.roadmap.title.split(" ")[0]!);
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("link", { name: content.roadmap.title }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(content.roadmap.title);
  await look(page, "road");

  const order = content.roadmap.stages.flatMap((s) => s.stepIds).map((id) => content.steps[id]!);
  await page.getByRole("link", { name: `Start: ${order[0]!.title}` }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`1. ${order[0]!.title}`);
  await look(page, "lesson");
  await page.getByRole("button", { name: "Start the test" }).click();
  await expect(page.getByText("Question 1 of")).toBeVisible();
  await page.getByRole("button", { name: "Look at the lesson" }).click();
  await page.getByRole("button", { name: "Finish without the test" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`2. ${order[1]!.title}`);
  await page.getByRole("link", { name: "Back to the map" }).click();
  await expect(page.getByRole("link", { name: `Continue: ${order[1]!.title}` })).toBeVisible();
  await page.getByRole("button", { name: /^\d+\. From volts to numbers/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("From volts to numbers");

  // Every drawing of every lesson also works under the strict policy of this site.
  for (const step of order) {
    await page.goto(`/road/${content.roadmap.id}/${step.id}`);
    await expect(page.getByText("Drawing", { exact: true })).toHaveCount(0);
    await expect(page.getByText("This drawing could not be shown")).toHaveCount(0);
  }
  // What a reader does is never sent.
  expect(sent).toEqual([]);
  expect(problems).toEqual([]);
});

test("a clicked word is looked up by the browser, and only after a language was chosen", async ({
  page,
}) => {
  const problems = listen(page);
  const content = await makeContent([
    [makeStep("How an arm bends", [textBlock("Muscles pull on the bones of the arm.")])],
  ]);
  await signIn(page, "clara@example.org");
  await page.goto("/share");
  await choose(page, content);
  await page.getByLabel("Your name on the hub").fill("Clara");
  await page.getByLabel("I may share this content").check();
  await page.getByRole("button", { name: "Share with everybody" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(content.roadmap.title);
  const asked: string[] = [];
  await page.route(/wik(ipedia|tionary)\.org/, (route) => {
    const url = new URL(route.request().url());
    asked.push(url.hostname);
    const title = url.searchParams.get("titles")!.split("|").at(-1)!;
    const text = `==English==\n# A thing.\n{{t+|fr|mot trouvé}}`;
    return route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: {
        query: { pages: [{ title, revisions: [{ slots: { main: { content: text } } }] }] },
      },
    });
  });
  await page.goto(`/road/${content.roadmap.id}/${content.roadmap.stages[0]!.stepIds[0]!}`);
  const words = page.locator("article.mr-step p").filter({ hasText: /\w{4}/ }).first();
  const at = { position: { x: 12, y: 12 } };
  await words.click(at);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(asked).toEqual([]);
  await page.getByLabel("Click a word to see it in").selectOption("fr");
  await look(page, "words");
  await page.setViewportSize({ width: 1440, height: 900 });
  await words.click(at);
  const box = page.getByRole("dialog");
  await expect(box.getByText("mot trouvé")).toBeVisible();
  await expect(box.getByRole("link")).toHaveAttribute("href", /wiktionary\.org/);
  await look(page, "word-box");
  await page.keyboard.press("Escape");
  await expect(box).toHaveCount(0);
  await words.selectText();
  await words.dispatchEvent("click");
  await expect(box).toBeVisible();
  await page.keyboard.press("Escape");
  // The choice stays in this browser.
  await page.reload();
  await expect(page.getByLabel("Click a word to see it in")).toHaveValue("fr");
  expect(problems).toEqual([]);
});

test("a question, a reply, an improvement, and a report", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const problems = listen(page);
  const keeper = await (await browser.newContext()).newPage();
  const moderator = await (await browser.newContext()).newPage();
  const content = await examples.orbits();
  const step = content.steps[content.roadmap.stages[0]!.stepIds[0]!]!;
  await signIn(keeper, "kim@example.org");
  await keeper.goto("/share");
  await choose(keeper, content);
  await keeper.getByLabel("Your name on the hub").fill("Kim");
  await keeper.getByLabel("I may share this content").check();
  await keeper.getByRole("button", { name: "Share with everybody" }).click();
  await expect(keeper.getByRole("heading", { level: 1 })).toHaveText(content.roadmap.title);
  const road = new URL(keeper.url()).pathname;
  const lesson = `${road}/${step.id}`;

  await signIn(page, "lee@example.org");
  await page.goto(road);
  await page.getByRole("button", { name: "Learn along" }).click();
  await expect(page.getByText("1 person learns this.")).toBeVisible();
  await page.goto(lesson);
  const talk = page.getByRole("region", { name: "Questions about this lesson" });
  await talk.getByLabel("Your name on the hub").fill("Lee");
  await page.getByLabel("What is unclear").fill("Why is this <b>so</b>?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByText("Why is this <b>so</b>?")).toBeVisible();

  // The keeper hears of it, answers, and Lee says that it helped.
  await keeper.goto("/");
  await expect(keeper.getByRole("img", { name: "1 new message" })).toBeVisible();
  await keeper.getByRole("link", { name: "Messages" }).click();
  await keeper.getByRole("link", { name: "Lee asked something" }).click();
  await keeper.getByText("Reply", { exact: true }).click();
  await keeper.getByLabel("Your reply to Lee").fill("Because it is.");
  await keeper.getByRole("button", { name: "Send" }).click();
  await expect(keeper.getByText("Because it is.")).toBeVisible();
  await page.goto("/messages");
  await expect(page.getByRole("link", { name: "Kim replied to you" })).toBeVisible();
  await look(page, "messages");
  await page.goto(lesson);
  await page.getByRole("button", { name: "This answers it" }).click();
  await expect(page.getByText("This answered the question")).toBeVisible();
  await look(page, "talk");

  // Lee and Kim change the title of the same lesson.
  await page.getByRole("link", { name: "Suggest an improvement" }).click();
  await page.getByLabel("Title", { exact: true }).fill("The title of Lee");
  await look(page, "suggest");
  await page.getByLabel("What do you improve").fill("A clearer title");
  await page.getByRole("button", { name: "Send to the keeper" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("A clearer title");
  const suggestion = new URL(page.url()).pathname;
  await keeper.goto("/share");
  await choose(
    keeper,
    await edit(content, (c) => void (c.steps[step.id]!.title = "The title of Kim")),
  );
  await keeper.getByLabel("What is new in this version?").fill("A new title");
  await keeper.getByLabel("I may share this content").check();
  await keeper.getByRole("button", { name: "Share with everybody" }).click();
  await expect(keeper.getByText("A new title")).toBeVisible();
  await keeper.goto(suggestion);
  await keeper.getByRole("button", { name: "Accept" }).click();
  await expect(keeper.getByText("the same places were changed")).toBeVisible();
  await look(keeper, "clash");
  await keeper.getByLabel("Take the suggestion").check();
  await keeper.getByRole("button", { name: "Accept" }).click();
  await expect(keeper.getByText("Made by: Kim, Lee")).toBeVisible();
  await look(keeper, "road-made-together");
  await keeper.goto(`${road}/changes?from=2&to=3`);
  await expect(keeper.locator("ins")).toContainText("Lee");
  await look(keeper, "changes");

  // A copy of one's own.
  await page.goto(road);
  await page.getByText("Make my own copy").first().click();
  await page.getByRole("button", { name: "Make my own copy" }).click();
  await expect(page.getByText("Copied from:")).toBeVisible();

  await page.goto(`${road}/report`);
  await page.getByLabel(/./).first().waitFor();
  await page.locator("textarea").fill("This is not right.");
  await page.locator("main button").last().click();
  // For others the page of the moderators is not there.
  expect((await page.goto("/moderate"))?.status()).toBe(404);
  await signIn(moderator, "moderator@example.org");
  await moderator.getByRole("link", { name: "Reports" }).click();
  await expect(moderator.getByText("This is not right.")).toBeVisible();
  await look(moderator, "moderate");
  await moderator.getByLabel("Reason, sent to the person").fill("Please check step 1.");
  await moderator.getByRole("button", { name: "Remove it" }).click();
  await expect(moderator.getByText("No open reports.")).toBeVisible();
  expect((await page.goto(road))?.status()).toBe(404);
  await keeper.goto("/account");
  await expect(keeper.getByText("Reason: Please check step 1.")).toBeVisible();
  await look(keeper, "account-removed");
  await keeper.getByLabel("Why should it come back?").fill("Step 1 is right.");
  await keeper.getByRole("button", { name: "Object" }).click();
  await expect(keeper.getByText("You objected.")).toBeVisible();
  await moderator.goto("/moderate");
  await moderator.getByRole("button", { name: "Put it back" }).click();
  await expect(moderator.getByText("Step 1 is right.")).toHaveCount(0);
  expect((await page.goto(road))?.status()).toBe(200);
  // The two answers with 404 are what this test asked for.
  expect(problems.filter((p) => !p.includes("404"))).toEqual([]);
});

test("from the Share button of the app to a public roadmap, through signing in", async ({
  page,
}) => {
  const content = await examples.bread();
  const post = (data: Buffer) => page.request.post("/api/v1/drafts", { data });
  expect((await post(Buffer.from("not a roadmap"))).status()).toBe(400);
  const answer = await post(Buffer.from(await writeRoadmapFile(content)));
  const { url } = (await answer.json()) as { url: string };
  await page.goto(url);
  await expect(page).toHaveURL(/sign-in\?next=/);
  await page.getByLabel("Your email address").fill("bo@example.org");
  await page.getByLabel("I am at least 16").check();
  await page.getByRole("button", { name: "Send me the link" }).click();
  await expect(page.getByRole("heading", { name: "Look in your mail" })).toBeVisible();
  const mail = (await readFile(mailbox, "utf8")).split("\n");
  await page.goto(mail.find((l) => l.startsWith("bo@example.org "))!.split(" ")[1]!);
  await page.getByRole("button", { name: "Sign in now" }).click();
  await expect(page.getByRole("heading", { name: "This becomes public" })).toBeVisible();
  await look(page, "share-from-app");
  await page.getByLabel("Your name on the hub").fill("Bo");
  await page.getByLabel("I may share this content").check();
  await page.getByRole("button", { name: "Share with everybody" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(content.roadmap.title);
  // It was used up.
  await page.goto(url);
  await expect(page.getByText("What the app sent is gone")).toBeVisible();
});

test("the app is connected, keeps a roadmap for its person, and opens it by a link", async ({
  page,
  browser,
}) => {
  const errors = listen(page);
  const content = await examples.bread();
  const { title } = content.roadmap;
  const file = Buffer.from(await writeRoadmapFile(content));
  const stranger = await (await browser.newContext()).newPage();
  const app = stranger.request;
  const started = await app.post("/api/v1/app/start", { data: "Ada PC" });
  const { code, secret, url } = (await started.json()) as Record<string, string>;
  const finish = () => app.post("/api/v1/app/finish", { data: secret! });
  expect((await finish()).status()).toBe(202);

  await signIn(page, "cy@example.org");
  await page.goto("/mine");
  await expect(page.getByText("Nothing here yet")).toBeVisible();
  await look(page, "mine-empty");
  await page.goto(url!);
  await expect(page.getByText(code!)).toBeVisible();
  await expect(page.getByText("Ada PC")).toBeVisible();
  await look(page, "connect");
  await page.getByRole("button", { name: "Yes, connect it" }).click();
  await expect(page.getByRole("heading", { name: "Connected" })).toBeVisible();

  const { key } = (await (await finish()).json()) as { key: string };
  expect((await finish()).status()).toBe(410);
  const headers = { authorization: `Bearer ${key}` };
  const me = await app.get("/api/v1/app/me", { headers });
  expect(await me.json()).toMatchObject({ email: "cy@example.org", news: 0 });
  expect((await app.get("/api/v1/app/me")).status()).toBe(401);
  expect((await app.post("/api/v1/app/keep", { data: file })).status()).toBe(401);
  const kept = await app.post("/api/v1/app/keep", { data: file, headers });
  const { path } = (await kept.json()) as { path: string };

  // Their own list shows it. Nobody else finds or opens it.
  await page.goto("/mine");
  await expect(page.getByText("Only you see this")).toBeVisible();
  await look(page, "mine");
  await page.getByRole("link", { name: title }).click();
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  await look(page, "kept");
  expect((await app.get(path)).status()).toBe(404);
  expect((await app.get(`${path}/file`)).status()).toBe(404);
  const first = content.roadmap.stages[0]!.stepIds[0]!;
  expect((await app.get(`${path}/${first}`)).status()).toBe(404);

  await page.getByRole("button", { name: "Let people with the link read it" }).click();
  const link = await page.getByLabel("The link").inputValue();
  await look(page, "kept-link");
  await stranger.goto(link);
  await expect(stranger.getByRole("heading", { level: 1 })).toHaveText(title);
  await expect(stranger.getByText("Somebody gave you this link.")).toBeVisible();
  await expect(stranger.getByRole("button", { name: "Close the link" })).toHaveCount(0);
  await stranger.goto(`${path}/${first}`);
  await expect(stranger.getByRole("heading", { level: 1 })).toContainText(
    content.steps[first]!.title,
  );
  await look(stranger, "kept-lesson");

  await page.getByRole("button", { name: "Close the link" }).click();
  await expect(page.getByRole("heading", { name: "Only you see this" })).toBeVisible();
  expect((await app.get(link)).status()).toBe(404);

  // From private to everybody goes through the same page as every sharing.
  await page.getByRole("link", { name: "Share with everybody" }).click();
  await expect(page.getByRole("heading", { name: "This becomes public" })).toBeVisible();

  await page.goto("/account");
  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByRole("button", { name: "Disconnect" })).toHaveCount(0);
  expect((await app.get("/api/v1/app/me", { headers })).status()).toBe(401);
  expect(errors).toEqual([]);
});

/** An app that is connected for whoever is signed in on the page. */
const connected = async (page: Page) => {
  const started = await page.request.post("/api/v1/app/start", { data: "A computer" });
  const { secret, url } = (await started.json()) as Record<string, string>;
  await page.goto(url!);
  await page.getByRole("button", { name: "Yes, connect it" }).click();
  await expect(page.getByRole("heading", { name: "Connected" })).toBeVisible();
  const done = await page.request.post("/api/v1/app/finish", { data: secret! });
  const { key } = (await done.json()) as { key: string };
  return { authorization: `Bearer ${key}` };
};

test("old exams stand beside a kept roadmap and under its lessons, and are shared only on request", async ({
  page,
  browser,
}) => {
  const errors = listen(page);
  const content = await makeContent([[makeStep("Rising"), makeStep("Baking")]]);
  const [first, second] = content.roadmap.stages[0]!.stepIds as [string, string];
  await signIn(page, "eva@example.org");
  const headers = await connected(page);
  const app = page.request;
  // A real picture, drawn here.
  const drawn = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [480, 240];
    const pen = canvas.getContext("2d")!;
    pen.fillStyle = "#ffd27a";
    pen.fillRect(0, 0, 480, 240);
    return canvas.toDataURL("image/jpeg").split(",")[1]!;
  });
  const jpeg = new Uint8Array(Buffer.from(drawn, "base64"));
  const picture = await pictureName(jpeg);
  const question = (at: number, text: string, lesson: string, more = {}) => ({
    at,
    text,
    options: ["It shrinks", "It rises", "It stays the same"],
    right: [1],
    opens: at,
    picture: false,
    area: at < 2 ? "Dough" : "Oven",
    lessons: [lesson],
    ...more,
  });
  const paper = newId();
  const exams = writeExams(
    {
      format: "mindroad-exams",
      formatVersion: 1,
      roadmap: content.roadmap.id,
      sortedBy: "Gemma",
      papers: [
        {
          id: paper,
          title: "The baker exam of spring",
          url: "https://example.org/spring.pdf",
          questions: [
            question(0, "What does warm dough do? Look at the picture.", first, {
              picture: true,
              images: [picture],
            }),
            question(1, "What did the authors of this study see in table 2?", first, {
              doubt: "It depends on the yeast.",
            }),
            question(2, "What does bread do in the oven?", second),
          ],
        },
      ],
    },
    new Map([[picture, jpeg]]),
  );
  const send = () => app.post("/api/v1/app/exams", { data: Buffer.from(exams), headers });
  expect((await app.post("/api/v1/app/exams", { data: Buffer.from(exams) })).status()).toBe(401);
  expect((await send()).status()).toBe(404);
  const file = Buffer.from(await writeRoadmapFile(content));
  const kept = await app.post("/api/v1/app/keep", { data: file, headers });
  const { path } = (await kept.json()) as { path: string };
  expect((await send()).status()).toBe(200);
  expect((await app.post("/api/v1/app/exams", { data: Buffer.from("no"), headers })).status()).toBe(
    400,
  );

  await page.goto(path);
  await expect(page.getByText("3 questions from real exams")).toBeVisible();
  await page.goto(`${path}/${first}`);
  await expect(page.getByText("2 questions about this lesson.")).toBeVisible();
  await look(page, "exam-lesson");
  await page.getByRole("link", { name: "Try them" }).click();
  await expect(page.getByRole("heading", { name: "Question 1 of 2" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Picture 1 of 1" })).toBeVisible();
  await page.getByRole("radio", { name: "It rises" }).check();
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByText("Official answer: It rises")).toBeVisible();
  await look(page, "exam-practice");
  await page.getByRole("button", { name: "Next question" }).click();
  await expect(page.getByText("seems to be about an article")).toBeVisible();
  await page.getByRole("radio", { name: "It shrinks" }).check();
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByText("Gemma has a doubt")).toBeVisible();
  await page.getByRole("button", { name: "Back to the lesson" }).last().click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Rising");

  // A whole exam, which goes on after the page was closed.
  await page.goto(`${path}/exams`);
  await look(page, "exam-list");
  await page.getByRole("link", { name: "The baker exam of spring" }).click();
  await page.getByRole("button", { name: "With a clock" }).click();
  await expect(page.getByRole("timer")).toBeVisible();
  await page.getByRole("radio", { name: "It rises" }).check();
  await look(page, "exam-sit");
  await page.reload();
  await page.getByRole("button", { name: "Go on" }).click();
  await expect(page.getByRole("radio", { name: "It rises" })).toBeChecked();
  await page.getByRole("button", { name: "Hand in", exact: true }).click();
  await page.getByRole("button", { name: "Hand in now" }).click();
  await expect(page.getByRole("heading", { name: "1 of 3 right" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Lesson: Baking" })).toBeVisible();
  await look(page, "exam-result");

  // Nobody else reaches the private ones, whatever address they try.
  const stranger = (await browser.newContext()).request;
  for (const to of [
    `${path}/exams`,
    `${path}/exams/paper/${paper}`,
    `${path}/exams/lesson/${first}`,
    `${path}/exams/picture/${picture}`,
  ])
    expect((await stranger.get(to)).status(), to).toBe(404);

  // Shared without them, and then with them.
  const share = async (withExams: boolean) => {
    await page.goto(`/share?kept=${path.split("/").at(-1)}`);
    const box = page.getByLabel("Share the old exams too (3 questions)");
    await expect(box).not.toBeChecked();
    if (withExams) await box.check();
    else await look(page, "exam-share");
    const name = page.getByLabel("Your name on the hub");
    if (await name.count()) await name.fill("Eva");
    await page.getByLabel("I may share this content").check();
    await page.getByRole("button", { name: "Share with everybody" }).click();
    await expect(page).toHaveURL(/\/road\//);
  };
  await share(false);
  const road = new URL(page.url()).pathname;
  expect((await stranger.get(`${road}/exams`)).status()).toBe(404);
  await share(true);
  await expect(page.getByText("3 questions from real exams")).toBeVisible();
  expect((await stranger.get(`${road}/exams/paper/${paper}`)).status()).toBe(200);
  const seen = await stranger.get(`${road}/exams/picture/${picture}`);
  expect(seen.headers()["content-type"]).toBe("image/jpeg");
  expect(errors).toEqual([]);
});

test("a reader comments on a lesson, and hears what the keeper did", async ({ page, browser }) => {
  const errors = listen(page);
  const content = await makeContent([[makeStep("Proving")]]);
  const step = content.roadmap.stages[0]!.stepIds[0]!;
  await signIn(page, "fay@example.org");
  const headers = await connected(page);
  const file = Buffer.from(await writeRoadmapFile(content));
  const kept = await page.request.post("/api/v1/app/keep", { data: file, headers });
  await page.goto(((await kept.json()) as { path: string }).path);
  await page.getByRole("button", { name: "Let people with the link read it" }).click();
  const link = await page.getByLabel("The link").inputValue();

  const reader = await (await browser.newContext()).newPage();
  await reader.goto(`${link}/${step}`);
  await expect(reader.getByRole("link", { name: "Sign in to comment" })).toBeVisible();
  await signIn(reader, "gus@example.org");
  await reader.goto(`${link}/${step}`);
  await reader.getByLabel("Your name on the hub").fill("Gus");
  await reader.getByLabel("Your comment on this lesson").fill("How long at 30 degrees?");
  await look(reader, "wish-write");
  await reader.getByRole("button", { name: "Send the comment" }).click();
  await expect(reader.getByText("You get a message when it is dealt with.")).toBeVisible();

  // The app of the keeper gets it, and says that it is done.
  await page.goto(`${link}/${step}`);
  await expect(page.getByText("How long at 30 degrees?")).toBeVisible();
  await look(page, "wish-keeper");
  const list = (await (await page.request.get("/api/v1/app/wishes", { headers })).json()) as {
    id: string;
    body: string;
  }[];
  expect(list.map((w) => w.body)).toEqual(["How long at 30 degrees?"]);
  const strange = (await browser.newContext()).request;
  expect((await strange.get("/api/v1/app/wishes")).status()).toBe(401);
  const said = await page.request.post("/api/v1/app/wishes", {
    data: `${list[0]!.id} done`,
    headers,
  });
  expect(await said.json()).toEqual({ done: true });
  await reader.goto("/messages");
  await expect(reader.getByText("made a change after your comment")).toBeVisible();

  // About all of it, on the page of the roadmap.
  await reader.goto(link);
  await reader.getByLabel("Your comment on the whole roadmap").fill("I miss rye bread.");
  await look(reader, "wish-whole");
  await reader.getByRole("button", { name: "Send the comment" }).click();
  await expect(reader.getByText("You get a message when it is dealt with.")).toBeVisible();
  await page.goto(link);
  await expect(page.getByText("I miss rye bread.")).toBeVisible();
  const open = (await (
    await page.request.get("/api/v1/app/wishes", { headers })
  ).json()) as unknown;
  expect(open).toMatchObject([{ step: "", body: "I miss rye bread." }]);
  await page.getByRole("button", { name: "Leave the roadmap as it is" }).click();
  await expect(page.getByText("stays as it is")).toBeVisible();
  // The link still works: a comment changes nothing about who may read it.
  expect((await reader.goto(link))?.status()).toBe(200);

  // The same on a public roadmap.
  await page.goto(`/share?kept=${link.split("/").at(-1)}`);
  await page.getByLabel("Your name on the hub").fill("Fay");
  await page.getByLabel("I may share this content").check();
  await page.getByRole("button", { name: "Share with everybody" }).click();
  await expect(page).toHaveURL(/\/road\//);
  await reader.goto(page.url());
  await reader.getByLabel("Your comment on the whole roadmap").fill("Now in public.");
  await reader.getByRole("button", { name: "Send the comment" }).click();
  await expect(reader.getByText("Now in public.")).toBeVisible();
  expect(errors).toEqual([]);
});

test("without scripts, a lesson can still be found and read", async ({ browser }) => {
  const page = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
  await page.goto("/");
  await expect(page.getByRole("searchbox")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("the pages around it, in both languages", async ({ page }) => {
  await page.goto("/rules");
  await look(page, "rules");
  await page.goto("/privacy");
  await look(page, "privacy");
  await page.goto("/terms");
  await look(page, "terms");
  await page.goto("/sign-in");
  await look(page, "sign-in");
  await page.getByRole("link", { name: "Français" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Se connecter");
  await look(page, "sign-in-fr");
  // It is remembered.
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
});

test("light or dark can be chosen, and is remembered", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: "Light or dark" }).click();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.goto("/rules");
  await expect(html).toHaveAttribute("data-theme", "dark");
  // The choice counts more than the device.
  await page.emulateMedia({ colorScheme: "dark" });
  await page.getByRole("button", { name: "Light or dark" }).click();
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "light");
});

test("a form on another site cannot act here", async ({ request }) => {
  const answer = await request.post("/sign-in", {
    headers: { origin: "https://evil.example" },
    form: { email: "ada@example.org", age: "on" },
  });
  expect(answer.status()).toBe(403);
  expect((await request.post("/account", { form: { do: "delete" } })).status()).toBe(403);
});
