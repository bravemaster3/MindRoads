import { newId, type Content } from "@mindroads/format";
import { afterAll, beforeAll, expect, it } from "vitest";
import { edit, makeContent, makeStep, textBlock } from "../../../../packages/format/src/testing.ts";
import { openAccounts } from "./auth.ts";
import { settingsFrom } from "./config.ts";
import { migrate, openDatabase, type Database } from "./db.ts";
import {
  accept,
  authorsOf,
  close,
  copy,
  readSuggestion,
  suggest,
  suggestionsOf,
} from "./improve.ts";
import type { Mail } from "./mail.ts";
import { decide, object, openReports, putBack, removed, tellNews } from "./moderate.ts";
import { chooseMail, noticesOf, sendMails, stopMail } from "./notices.ts";
import { profileOf, read, report, setName, share, type Profile } from "./sharing.ts";
import { diskStore, type Store } from "./store.ts";
import { goAlong, say, solve, takeBack, threadsOf } from "./talk.ts";
import { smallDatabase, smallFolder } from "./testing.ts";

let db: Database;
let store: Store;
const closing: (() => unknown)[] = [];
beforeAll(async () => {
  const [base, folder] = await Promise.all([smallDatabase(), smallFolder()]);
  db = openDatabase(base.url, 1);
  store = diskStore(folder.path);
  const settings = settingsFrom({
    HUB_URL: "http://localhost:3000",
    DATABASE_URL: base.url,
    CONTENT_DIR: folder.path,
    SESSION_SECRET: "a secret that is only for the tests",
    CONTACT_NAME: "Tests",
    CONTACT_EMAIL: "hub@example.org",
    GOOGLE_CLIENT_ID: "x",
    GOOGLE_CLIENT_SECRET: "y",
  });
  await migrate(db, openAccounts(settings, db).migrate);
  closing.push(() => db.end(), base.stop, folder.remove);
}, 60_000);
afterAll(async () => {
  for (const end of closing) await end();
});

const person = async (name: string): Promise<Profile & { email: string }> => {
  const user = newId();
  const email = `${user}@example.org`;
  await db.query(
    `insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
     values ($1, '', $2, true, now(), now())`,
    [user, email],
  );
  const profile = await profileOf(db, user);
  await setName(db, profile.id, name);
  return { ...profile, name, email };
};
const all = () => ({ db, store });
const kinds = async (p: Profile) => (await noticesOf(db, p.id)).map((n) => n.kind);
const bodyOf = (c: Content, step: string) => {
  const block = c.steps[step]!.blocks[0]!;
  return block.type === "text" ? block.body : "";
};
const rewrite = (c: Content, step: string, body: string) =>
  edit(c, (x) => {
    const block = x.steps[step]!.blocks[0]!;
    if (block.type === "text") block.body = body;
  });

const shared = async () => {
  const [ada, eve] = [await person("Ada"), await person("Eve")];
  const [one, two] = [
    makeStep("One", [textBlock("The first text.")]),
    makeStep("Two", [textBlock("The second text.")]),
  ];
  const content = await makeContent([[one, two]]);
  await share(all(), ada, content, "First");
  return { ada, eve, content, id: content.roadmap.id, one: one.id, two: two.id };
};

it("makes a copy that names the original, and takes improvements back from it", async () => {
  const { ada, eve, id, one } = await shared();
  const { id: mine } = await copy(all(), eve, id, "Copied");
  expect(mine).not.toBe(id);
  const copied = (await read(all(), mine))!;
  expect(copied.card.keeper).toBe("Eve");
  expect(copied.origin?.id).toBe(id);
  const better = await rewrite(copied.content, one, "A better first text.");
  const suggestion = await suggest(all(), eve, id, better, "Clearer");
  expect(await kinds(ada)).toContain("suggestion");
  expect(await accept(all(), ada.id, id, suggestion, {})).toEqual({ number: 2 });
  const now = (await read(all(), id))!;
  expect(bodyOf(now.content, one)).toBe("A better first text.");
  // The original does not become a copy of itself, and stays with its keeper.
  expect(now.origin).toBeNull();
  expect(now.card.keeper).toBe("Ada");
  expect(await authorsOf(all(), id)).toEqual(["Ada", "Eve"]);
  expect(await kinds(eve)).toContain("accepted");
});

it("accepts two suggestions for different lessons without any work", async () => {
  const { ada, eve, content, id, one, two } = await shared();
  const a = await suggest(all(), eve, id, await rewrite(content, one, "New one."), "One");
  const b = await suggest(all(), eve, id, await rewrite(content, two, "New two."), "Two");
  await accept(all(), ada.id, id, a, {});
  expect(await accept(all(), ada.id, id, b, {})).toEqual({ number: 3 });
  const now = (await read(all(), id))!.content;
  expect([bodyOf(now, one), bodyOf(now, two)]).toEqual(["New one.", "New two."]);
});

it("asks the keeper when both changed the same place, and does nothing until then", async () => {
  const { ada, eve, content, id, one } = await shared();
  const offered = await suggest(all(), eve, id, await rewrite(content, one, "Eve's."), "Mine");
  await share(all(), ada, await rewrite(content, one, "Ada's."), "Changed");
  const first = await accept(all(), ada.id, id, offered, {});
  expect("open" in first && first.open).toHaveLength(1);
  expect((await read(all(), id))!.card.version).toBe(2);
  expect((await suggestionsOf(all(), id))[0]!.state).toBe("open");
  const key = "open" in first ? first.open[0]!.path.join("/") : "";
  expect(await accept(all(), ada.id, id, offered, { [key]: "theirs" })).toEqual({ number: 3 });
  expect(bodyOf((await read(all(), id))!.content, one)).toBe("Eve's.");
});

it("lets only the keeper decide, and only the author take it back", async () => {
  const { ada, eve, content, id, one } = await shared();
  const make = async (text: string) =>
    suggest(all(), eve, id, await rewrite(content, one, text), "Why");
  const a = await make("A");
  await expect(accept(all(), eve.id, id, a, {})).rejects.toThrow("not_yours");
  expect(await close(all(), eve.id, id, a, { state: "declined", answer: "No" })).toBe(false);
  expect(await close(all(), ada.id, id, a, { state: "withdrawn" })).toBe(false);
  expect(await close(all(), ada.id, id, a, { state: "declined", answer: " " })).toBe(false);
  expect(await close(all(), ada.id, id, a, { state: "declined", answer: "Not now" })).toBe(true);
  expect((await readSuggestion(all(), id, a))?.line).toMatchObject({
    state: "declined",
    answer: "Not now",
  });
  expect(await close(all(), eve.id, id, await make("B"), { state: "withdrawn" })).toBe(true);
  await expect(accept(all(), ada.id, id, a, {})).rejects.toThrow("nothing_new");
});

it("refuses a suggestion without a change, or from another roadmap", async () => {
  const { eve, content, id } = await shared();
  const other = await shared();
  await expect(suggest(all(), eve, id, content, "Same")).rejects.toThrow("nothing_new");
  await expect(suggest(all(), eve, id, other.content, "Other")).rejects.toThrow("other_roadmap");
});

it("keeps questions and replies with their lesson, and tells those who take part", async () => {
  const { ada, eve, id, one, two } = await shared();
  const zoe = await person("Zoe");
  const at = { road: id, step: one, number: 1 };
  const question = await say(db, eve, { ...at, body: "Why?" });
  expect(await kinds(ada)).toContain("question");
  const reply = await say(db, zoe, { ...at, body: "Because.", thread: question });
  expect(await kinds(eve)).toContain("reply");
  expect(await kinds(zoe)).toEqual([]);
  expect(await threadsOf(db, id, two)).toEqual([]);
  // Zoe did not ask. Eve did.
  expect(await solve(db, zoe.id, reply)).toBe(false);
  expect(await solve(db, eve.id, reply)).toBe(true);
  expect(await kinds(zoe)).toEqual(["solved"]);
  expect((await threadsOf(db, id, one))[0]).toMatchObject({ solvedBy: reply, author: "Eve" });
  // A reply cannot be put under a question of another lesson.
  await expect(
    say(db, zoe, { road: id, step: two, number: 1, body: "x", thread: question }),
  ).rejects.toThrow("invalid");
  expect(await takeBack(db, zoe.id, question)).toBe(false);
  expect(await takeBack(db, eve.id, question)).toBe(true);
  // The reply is worth keeping, the words of the question are gone.
  expect((await threadsOf(db, id, one))[0]).toMatchObject({ body: "", gone: "author" });
});

const outbox = () => {
  const mails: Mail[] = [];
  return { mails, post: (m: Mail) => Promise.resolve(void mails.push(m)) };
};
const how = { url: "https://hub.example", perDay: 1000 };

it("puts what waits into one mail, sends it once, and stops when asked", async () => {
  const { ada, eve, id, one } = await shared();
  await say(db, eve, { road: id, step: one, number: 1, body: "First question" });
  await say(db, eve, { road: id, step: one, number: 1, body: "Second question" });
  // Not yet: something more may come in the next moments.
  const early = outbox();
  await sendMails(db, early.post, how);
  expect(early.mails.filter((m) => m.to === ada.email)).toEqual([]);
  const { mails, post } = outbox();
  await sendMails(db, post, how, "0 seconds");
  const mine = mails.filter((m) => m.to === ada.email);
  expect(mine).toHaveLength(1);
  expect(mine[0]!.text).toContain("First question");
  expect(mine[0]!.text).toContain("Second question");
  expect(mine[0]!.text).toContain(`https://hub.example/road/${id}/${one}#c-`);
  // Nobody's address is told to anybody else.
  expect(mine[0]!.text).not.toContain(eve.email);
  const again = outbox();
  await sendMails(db, again.post, how, "0 seconds");
  expect(again.mails.filter((m) => m.to === ada.email)).toEqual([]);

  const key = new URL(mine[0]!.stop!).searchParams.get("key")!;
  expect(await stopMail(db, "wrong")).toBe(false);
  expect(await stopMail(db, key)).toBe(true);
  await say(db, eve, { road: id, step: one, number: 1, body: "Third" });
  const last = outbox();
  await sendMails(db, last.post, how, "0 seconds");
  expect(last.mails.filter((m) => m.to === ada.email)).toEqual([]);
});

it("does not send more than the day allows, and keeps the rest", async () => {
  const { ada, eve, id, one } = await shared();
  await say(db, eve, { road: id, step: one, number: 1, body: "Late" });
  const full = outbox();
  await sendMails(db, full.post, { ...how, perDay: 1 }, "0 seconds");
  const next = outbox();
  await sendMails(db, next.post, how, "0 seconds");
  const to = [...full.mails, ...next.mails].filter((m) => m.to === ada.email);
  expect(full.mails.length).toBeLessThanOrEqual(1);
  expect(to).toHaveLength(1);
});

it("reminds once a week, and only those who asked", async () => {
  const { eve, id } = await shared();
  const zoe = await person("Zoe");
  for (const p of [eve, zoe]) await goAlong(db, p.id, id, true);
  await db.query("update companions set created_at = now() - interval '2 days'");
  await chooseMail(db, eve.id, { direct: true, weekly: true, news: false });
  const { mails, post } = outbox();
  await sendMails(db, post, how, "0 seconds");
  await sendMails(db, post, how, "0 seconds");
  expect(mails.filter((m) => m.to === eve.email)).toHaveLength(1);
  expect(mails.find((m) => m.to === eve.email)?.text).toContain("2 people learn it");
  expect(mails.filter((m) => m.to === zoe.email)).toEqual([]);
});

it("sends news only to those who said yes", async () => {
  const [yes, no] = [await person("Yes"), await person("No")];
  await chooseMail(db, yes.id, { direct: false, weekly: false, news: true });
  expect(await tellNews(db, "There is something new.")).toBe(1);
  expect(await kinds(yes)).toEqual(["news"]);
  expect(await kinds(no)).toEqual([]);
});

it("removes with a reason, hears the objection, and puts it back", async () => {
  const { ada, eve, content, id } = await shared();
  const made = await report(db, { roadmap: id, reason: "wrong", details: "Not true" });
  expect((await openReports(db)).map((r) => r.id)).toContain(made);
  expect(await decide(db, eve.id, made, { remove: true, words: "" })).toBeNull();
  expect(await decide(db, eve.id, made, { remove: true, words: "It is wrong." })).toEqual({
    email: null,
    removed: true,
  });
  expect(await read(all(), id)).toBeNull();
  // The keeper cannot simply share it again.
  const next = await edit(content, (c) => void (c.roadmap.title = "Again"));
  await expect(share(all(), ada, next, "Again")).rejects.toThrow("removed");
  expect((await noticesOf(db, ada.id))[0]).toMatchObject({ kind: "removed", body: "It is wrong." });
  expect(await object(db, eve.id, id, "Mine")).toBe(false);
  expect(await object(db, ada.id, id, "It is right, see step 2.")).toBe(true);
  expect((await removed(db)).find((r) => r.id === id)?.objection).toContain("step 2");
  expect(await putBack(db, id)).toBe(true);
  expect(await read(all(), id)).not.toBeNull();
});

it("removes a comment and leaves the roadmap", async () => {
  const { ada, eve, id, one } = await shared();
  const comment = await say(db, eve, { road: id, step: one, number: 1, body: "Something bad" });
  const made = await report(db, { roadmap: id, reason: "harmful", details: "Look", comment });
  expect((await openReports(db)).find((r) => r.id === made)?.comment).toBe("Something bad");
  await decide(db, ada.id, made, { remove: true, words: "Unkind" });
  expect(await threadsOf(db, id, one)).toEqual([]);
  expect(await read(all(), id)).not.toBeNull();
  expect(await kinds(eve)).toEqual(["removed"]);
});
