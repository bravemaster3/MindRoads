import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { writeRoadmapFile, type Content } from "../../packages/format/src/index.ts";
import { edit } from "../../packages/format/src/testing.ts";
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
  await page.getByLabel("Your name on the hub").fill("Lee");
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
