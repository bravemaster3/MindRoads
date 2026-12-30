import { newId, writeRoadmapFile } from "@mindroads/format";
import { afterAll, beforeAll, expect, it } from "vitest";
import { edit, makeContent, makeStep } from "../../../../packages/format/src/testing.ts";
import { allow, appsOf, dropApp, finishLink, personOfApp, startLink, waiting } from "./apps.ts";
import { openAccounts } from "./auth.ts";
import { settingsFrom } from "./config.ts";
import { migrate, openDatabase, type Database } from "./db.ts";
import { dropKept, keep, keptOf, openLink, readKept } from "./kept.ts";
import { forgetName, profileOf, read, search, share } from "./sharing.ts";
import { diskStore } from "./store.ts";
import { smallDatabase, smallFolder } from "./testing.ts";

let db: Database;
let folder: string;
const closing: (() => unknown)[] = [];
beforeAll(async () => {
  const [base, disk] = await Promise.all([smallDatabase(), smallFolder()]);
  db = openDatabase(base.url, 1);
  folder = disk.path;
  const settings = settingsFrom({
    HUB_URL: "http://localhost:3000",
    DATABASE_URL: base.url,
    CONTENT_DIR: disk.path,
    SESSION_SECRET: "a secret that is only for the tests",
    CONTACT_NAME: "Tests",
    CONTACT_EMAIL: "hub@example.org",
    GOOGLE_CLIENT_ID: "x",
    GOOGLE_CLIENT_SECRET: "y",
  });
  await migrate(db, openAccounts(settings, db).migrate);
  closing.push(() => db.end(), base.stop, disk.remove);
}, 60_000);
afterAll(async () => {
  for (const end of closing) await end();
});
const person = async () => {
  const user = newId();
  await db.query(
    `insert into "user" (id, name, email, "emailVerified") values ($1, 'x', $2, true)`,
    [user, `${user}@example.org`],
  );
  return { user, id: (await profileOf(db, user)).id };
};

const small = async () => makeContent([[makeStep("One")]]);

it("shows a kept roadmap to its person only, until the link is open", async () => {
  const [ada, bo] = [await person(), await person()];
  const content = await small();
  const key = (await keep(db, ada.id, await writeRoadmapFile(content)))!;
  expect((await readKept(db, key, ada.id))?.mine).toBe(true);
  expect(await readKept(db, key, bo.id)).toBeNull();
  expect(await readKept(db, key, null)).toBeNull();
  // Neither the shared pages nor the search know it.
  expect(await read({ db, store: diskStore(folder) }, content.roadmap.id)).toBeNull();
  expect((await search(db, { query: "", page: 0 })).cards).toEqual([]);

  // Somebody else cannot open, close or remove it.
  expect(await openLink(db, bo.id, key, true)).toBeNull();
  await dropKept(db, bo.id, key);
  expect(await openLink(db, ada.id, key, true)).toBe(key);
  const seen = await readKept(db, key, null);
  expect(seen).toMatchObject({ mine: false, open: true });
  expect(seen?.content.roadmap.id).toBe(content.roadmap.id);

  // Closing gives a new address, so the old one is of no use, also when it is opened again.
  const next = (await openLink(db, ada.id, key, false))!;
  expect(next).not.toBe(key);
  expect(await readKept(db, next, null)).toBeNull();
  await openLink(db, ada.id, next, true);
  expect(await readKept(db, key, null)).toBeNull();
});

it("puts a newer one in the place of the older, under the same link", async () => {
  const ada = await person();
  const content = await small();
  const key = await keep(db, ada.id, await writeRoadmapFile(content));
  await openLink(db, ada.id, key!, true);
  const newer = await edit(content, (c) => {
    c.roadmap.title = "Another title";
  });
  expect(await keep(db, ada.id, await writeRoadmapFile(newer))).toBe(key);
  const all = await keptOf(db, ada.id);
  expect(all).toHaveLength(1);
  expect(all[0]).toMatchObject({ title: "Another title", open: true, shared: false });
  await expect(keep(db, ada.id, new Uint8Array([1, 2, 3]))).rejects.toThrow();
});

it("says that it is shared only when this person shared it", async () => {
  const [ada, bo] = [await person(), await person()];
  const content = await small();
  const file = await writeRoadmapFile(content);
  await Promise.all([keep(db, ada.id, file), keep(db, bo.id, file)]);
  await share({ db, store: diskStore(folder) }, { id: ada.id, name: "Ada" }, content, "First");
  expect((await keptOf(db, ada.id))[0]?.shared).toBe(true);
  expect((await keptOf(db, bo.id))[0]?.shared).toBe(false);
});

it("connects an app only after its person said yes, and gives the key once", async () => {
  const ada = await person();
  const { code, secret } = (await startLink(db, "Ada's <b>PC</b>"))!;
  expect(await waiting(db, code)).toBe("Adas bPCb");
  expect(await finishLink(db, secret)).toBe("waiting");
  expect(await finishLink(db, code)).toBeNull();
  expect(await allow(db, code, ada.id)).toBe(true);
  // A second person cannot take over the same code.
  expect(await allow(db, code, (await person()).id)).toBe(false);
  const given = await finishLink(db, secret);
  if (!given || given === "waiting") throw new Error("no key");
  expect(await finishLink(db, secret)).toBeNull();
  expect((await personOfApp(db, `Bearer ${given.key}`))?.profile).toBe(ada.id);
  for (const wrong of [undefined, "", given.key, `Bearer ${secret}`])
    expect(await personOfApp(db, wrong)).toBeNull();

  const [app] = await appsOf(db, ada.id);
  await dropApp(db, ada.id, app!.id);
  expect(await personOfApp(db, `Bearer ${given.key}`)).toBeNull();
});

it("is too late after ten minutes", async () => {
  const { code, secret } = (await startLink(db, "PC"))!;
  await db.query("update app_links set created_at = now() - interval '11 minutes'");
  expect(await allow(db, code, (await person()).id)).toBe(false);
  expect(await finishLink(db, secret)).toBeNull();
});

it("removes everything that only they saw when somebody deletes the account", async () => {
  const ada = await person();
  const key = (await keep(db, ada.id, await writeRoadmapFile(await small())))!;
  await openLink(db, ada.id, key, true);
  await forgetName(db, ada.user);
  expect(await readKept(db, key, null)).toBeNull();
  expect(await keptOf(db, ada.id)).toEqual([]);
});
