import { newId, type Content } from "@mindroads/format";
import { afterAll, beforeAll, expect, it } from "vitest";
import {
  edit,
  makeContent,
  makeSource,
  makeStep,
} from "../../../../packages/format/src/testing.ts";
import { openAccounts, type Accounts } from "./auth.ts";
import { settingsFrom } from "./config.ts";
import { migrate, openDatabase, type Database } from "./db.ts";
import {
  LIMIT_PER_DAY,
  cleanName,
  profileOf,
  read,
  report,
  search,
  setName,
  share,
  withdraw,
  type Profile,
} from "./sharing.ts";
import { diskStore, type Store } from "./store.ts";
import { smallDatabase, smallFolder } from "./testing.ts";

let db: Database;
let store: Store;
let accounts: Accounts;
const links: string[] = [];
const closing: (() => unknown)[] = [];

beforeAll(async () => {
  const [base, folder] = await Promise.all([smallDatabase(), smallFolder()]);
  db = openDatabase(base.url, 1);
  store = diskStore(folder.path);
  const settings = settingsFrom({
    HUB_URL: "http://localhost:3000/",
    DATABASE_URL: base.url,
    CONTENT_DIR: folder.path,
    SESSION_SECRET: "a secret that is only for the tests",
    SMTP_URL: "smtp://localhost",
    MAIL_FROM: "hub@example.org",
    EMAIL_SIGN_IN: "true",
    CONTACT_NAME: "Tests",
    CONTACT_EMAIL: "hub@example.org",
  });
  accounts = openAccounts(settings, db, (_to, link) => {
    links.push(link);
    return Promise.resolve();
  });
  await migrate(db, accounts.migrate);
  closing.push(() => db.end(), base.stop, folder.remove);
}, 60_000);
afterAll(async () => {
  for (const close of closing) await close();
});

const person = async (name: string | null = "Ada"): Promise<Profile & { user: string }> => {
  const user = newId();
  await db.query(
    `insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
     values ($1, '', $2, true, now(), now())`,
    [user, `${user}@example.org`],
  );
  const profile = await profileOf(db, user);
  if (name) await setName(db, profile.id, name);
  return { ...profile, name, user };
};
const roadmap = (title = "A roadmap") =>
  makeContent([[makeStep("One"), makeStep("Two")]], [makeSource()]).then((c) =>
    edit(c, (x) => void (x.roadmap.title = title)),
  );
const retitled = (c: Content, title: string) => edit(c, (x) => void (x.roadmap.title = title));
const all = () => ({ db, store });

it("applies the same changes to the database only once", async () => {
  expect(await migrate(db, accounts.migrate)).toEqual([]);
});

it("gives back exactly what was shared", async () => {
  const [ada, content] = [await person(), await roadmap()];
  expect(await share(all(), ada, content, "First")).toEqual({ id: content.roadmap.id, number: 1 });
  const found = await read(all(), content.roadmap.id);
  expect(found?.content).toEqual(content);
  expect(found?.card).toMatchObject({ keeper: "Ada", version: 1, steps: 2 });
});

it("numbers the versions and keeps the old ones readable", async () => {
  const [ada, first] = [await person(), await roadmap("Old title")];
  await share(all(), ada, first, "First");
  const second = await retitled(first, "New title");
  expect((await share(all(), ada, second, "Better title")).number).toBe(2);
  const found = await read(all(), first.roadmap.id);
  expect(found?.content.roadmap.title).toBe("New title");
  expect(found?.versions.map((v) => [v.number, v.message])).toEqual([
    [2, "Better title"],
    [1, "First"],
  ]);
  expect((await read(all(), first.roadmap.id, 1))?.content).toEqual(first);
  expect(await read(all(), first.roadmap.id, 3)).toBeNull();
  await expect(share(all(), ada, second, "Again")).rejects.toThrow("nothing_new");
});

it("lets nobody but the keeper add a version or take it down", async () => {
  const [ada, eve, content] = [await person(), await person("Eve"), await roadmap()];
  await share(all(), ada, content, "First");
  const changed = await retitled(content, "Mine now");
  await expect(share(all(), eve, changed, "Taken")).rejects.toThrow("not_yours");
  expect(await withdraw(db, eve.id, content.roadmap.id)).toBe(false);
  expect(await withdraw(db, ada.id, content.roadmap.id)).toBe(true);
  expect(await read(all(), content.roadmap.id)).toBeNull();
  // Its number and its history go on when it comes back.
  expect((await share(all(), ada, content, "Back")).number).toBe(1);
  expect(await read(all(), content.roadmap.id)).not.toBeNull();
});

it("refuses content that was changed after it was sealed, and people without a name", async () => {
  const [ada, content] = [await person(), await roadmap()];
  const step = Object.keys(content.steps)[0]!;
  const forged = structuredClone(content);
  forged.steps[step]!.title = "Something else";
  await expect(share(all(), ada, forged, "First")).rejects.toThrow("invalid");
  const extra = structuredClone(content) as unknown as { roadmap: Record<string, unknown> };
  extra.roadmap["answers"] = ["what a learner wrote"];
  await expect(share(all(), ada, extra as unknown as Content, "First")).rejects.toThrow("invalid");
  await expect(share(all(), await person(null), content, "First")).rejects.toThrow("no_name");
  expect(await read(all(), content.roadmap.id)).toBeNull();
});

it("gives versions that arrive together different numbers", async () => {
  const [ada, content] = [await person(), await roadmap()];
  await share(all(), ada, content, "First");
  const versions = await Promise.all(["B", "C", "D"].map((t) => retitled(content, t)));
  const numbers = await Promise.all(versions.map((v) => share(all(), ada, v, "Next")));
  expect(numbers.map((n) => n.number).sort()).toEqual([2, 3, 4]);
});

it("stops somebody who shares far too much in a day", async () => {
  const [ada, content] = [await person(), await roadmap()];
  for (let i = 0; i < LIMIT_PER_DAY; i += 1)
    await share(all(), ada, await retitled(content, `Title ${i}`), "Next");
  await expect(share(all(), ada, content, "One more")).rejects.toThrow("too_many");
});

it("finds by words, and also with a typing error", async () => {
  const [ada, content] = [await person(), await roadmap("Photosynthesis in green leaves")];
  await share(all(), ada, content, "First");
  const ids = async (query: string) => (await search(db, { query })).cards.map((c) => c.id);
  expect(await ids("green photosynthesis")).toContain(content.roadmap.id);
  expect((await ids("photosyntesis"))[0]).toBe(content.roadmap.id);
  expect(await ids("volcanoes")).toEqual([]);
  // Signs that mean something to a search must not break it.
  expect(await ids(`'"%( & | !`)).toEqual([]);
  await withdraw(db, ada.id, content.roadmap.id);
  expect(await ids("photosynthesis")).toEqual([]);
});

it("keeps a report", async () => {
  const [ada, content] = [await person(), await roadmap()];
  await share(all(), ada, content, "First");
  const id = await report(db, { roadmap: content.roadmap.id, reason: "wrong", details: "Step 2" });
  const { rows } = await db.query("select reason, email from reports where id = $1", [id]);
  expect(rows).toEqual([{ reason: "wrong", email: null }]);
});

it("cleans a name, or refuses it", () => {
  expect(cleanName("  Ada \u200b Lovelace\n")).toBe("Ada Lovelace");
  expect(cleanName("A")).toBeNull();
  expect(cleanName("\u200b\u200b\u200b")).toBeNull();
});

/** What a browser does with the link in the message. */
const signIn = async (email: string) => {
  await accounts.auth.api.signInMagicLink({ body: { email }, headers: new Headers() });
  const token = new URL(links.at(-1)!).searchParams.get("token")!;
  const verify = () =>
    accounts.auth.handler(
      new Request(`http://localhost:3000/api/auth/magic-link/verify?token=${token}&callbackURL=/`),
    );
  return { token, verify, answer: await verify() };
};
const cookieOf = (r: Response) =>
  new Headers({
    cookie: r.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; "),
  });

it("signs in with a link, once", async () => {
  const { token, verify, answer } = await signIn("ada@example.org");
  const session = await accounts.auth.api.getSession({ headers: cookieOf(answer) });
  expect(session?.user.email).toBe("ada@example.org");
  expect((await verify()).headers.getSetCookie()).toEqual([]);
  const { rows } = await db.query<{ all: string }>(
    "select string_agg(identifier || value, ' ') as all from verification",
  );
  expect(rows[0]?.all ?? "").not.toContain(token);
});

it("forgets a person and keeps what they shared", async () => {
  const headers = cookieOf((await signIn("grace@example.org")).answer);
  const { user } = (await accounts.auth.api.getSession({ headers }))!;
  const profile = await profileOf(db, user.id);
  await setName(db, profile.id, "Grace");
  const content = await roadmap("Compilers");
  await share(all(), { ...profile, name: "Grace" }, content, "First");
  await accounts.auth.api.deleteUser({ body: {}, headers });
  const { rows } = await db.query(`select 1 from "user" where email = 'grace@example.org'`);
  expect(rows).toEqual([]);
  const found = await read(all(), content.roadmap.id);
  expect(found?.card.keeper).toBeNull();
  expect(found?.versions[0]?.author).toBeNull();
});
