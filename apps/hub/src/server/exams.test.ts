import {
  newId,
  pictureName,
  writeExams,
  writeRoadmapFile,
  type Exams,
  type Id,
} from "@mindroads/format";
import { afterAll, beforeAll, expect, it } from "vitest";
import { makeContent, makeStep } from "../../../../packages/format/src/testing.ts";
import { openAccounts } from "./auth.ts";
import { settingsFrom } from "./config.ts";
import { migrate, openDatabase, type Database } from "./db.ts";
import { countOf, examsOf, keepExams, pictureAt, questionsAt, shareExams } from "./exams.ts";
import { dropKept, keep } from "./kept.ts";
import { noticesOf } from "./notices.ts";
import { forgetName, profileOf, setName, type Profile } from "./sharing.ts";
import { smallDatabase, smallFolder } from "./testing.ts";
import { closeWish, dropWish, openWishes, wish, wishesAt } from "./wishes.ts";

let db: Database;
const closing: (() => unknown)[] = [];
beforeAll(async () => {
  const [base, disk] = await Promise.all([smallDatabase(), smallFolder()]);
  db = openDatabase(base.url, 1);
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
const person = async (name: string): Promise<Profile & { user: string }> => {
  const user = newId();
  await db.query(
    `insert into "user" (id, name, email, "emailVerified") values ($1, 'x', $2, true)`,
    [user, `${user}@example.org`],
  );
  const { id } = await profileOf(db, user);
  await setName(db, id, name);
  return { user, id, name };
};

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 7]);
const packed = async (roadmap: Id, lesson: Id, text = "What rises?") => {
  const name = await pictureName(jpeg);
  const question = {
    at: 0,
    text,
    options: ["Dough", "Stone"],
    right: [0],
    opens: 0,
    picture: true,
    images: [name],
    lessons: [lesson],
  };
  const exams: Exams = {
    format: "mindroad-exams",
    formatVersion: 1,
    roadmap,
    sortedBy: "gemma",
    // The same question in two papers.
    papers: [
      { id: newId(), title: "Spring", questions: [question] },
      { id: newId(), title: "Autumn", questions: [question] },
    ],
  };
  return { name, exams, file: writeExams(exams, new Map([[name, jpeg]])) };
};
const kept = async (owner: Id) => {
  const content = await makeContent([[makeStep("One")]]);
  const key = (await keep(db, owner, await writeRoadmapFile(content)))!;
  const roadmap = content.roadmap.id;
  return { key, roadmap, lesson: Object.keys(content.steps)[0]! };
};

it("keeps exams for their person, and shows a copy only after they said so", async () => {
  const ada = await person("Ada");
  const { key, roadmap, lesson } = await kept(ada.id);
  const { file, exams, name } = await packed(roadmap, lesson);
  expect(await keepExams(db, ada.id, file)).toBe("kept");
  const [own, out] = [false, true].map((shared) => ({ owner: ada.id, roadmap, shared }));

  const set = await examsOf(db, own!);
  expect(countOf(set)).toBe(2);
  // Twice in the papers, once under the lesson.
  expect(set?.lessons).toEqual({ [lesson]: 1 });
  expect(await questionsAt(db, own!, "lesson", lesson)).toHaveLength(1);
  expect((await questionsAt(db, own!, "paper", exams.papers[1]!.id))[0]?.text).toBe("What rises?");
  expect(await pictureAt(db, own!, name)).toEqual(jpeg);
  expect(await examsOf(db, out!)).toBeNull();
  expect(await pictureAt(db, out!, name)).toBeNull();

  await shareExams(db, ada.id, roadmap, true);
  expect(countOf(await examsOf(db, out!))).toBe(2);
  expect(await pictureAt(db, out!, name)).toEqual(jpeg);
  // A later change in the app is private until it is shared again.
  await keepExams(db, ada.id, (await packed(roadmap, lesson, "What sinks?")).file);
  expect((await questionsAt(db, own!, "lesson", lesson))[0]?.text).toBe("What sinks?");
  expect((await questionsAt(db, out!, "lesson", lesson))[0]?.text).toBe("What rises?");
  await shareExams(db, ada.id, roadmap, false);
  expect(await examsOf(db, out!)).toBeNull();

  // The last paper was removed in the app.
  await keepExams(db, ada.id, writeExams({ ...exams, papers: [] }, new Map()));
  expect(await examsOf(db, own!)).toBeNull();
  await keepExams(db, ada.id, file);
  await dropKept(db, ada.id, key);
  expect(await examsOf(db, own!)).toBeNull();
  const left = await db.query("select 1 from exam_pictures where owner_id = $1", [ada.id]);
  expect(left.rowCount).toBe(0);
});

it("takes no exams for a roadmap that is not there, and all of them go with the account", async () => {
  const [ada, bo] = [await person("Ada"), await person("Bo")];
  const { roadmap, lesson } = await kept(ada.id);
  const { file } = await packed(roadmap, lesson);
  expect(await keepExams(db, bo.id, file)).toBe("none");
  await expect(keepExams(db, ada.id, new Uint8Array([1, 2]))).rejects.toThrow();
  await keepExams(db, ada.id, file);
  await shareExams(db, ada.id, roadmap, true);
  await forgetName(db, ada.user);
  const left = await db.query("select 1 from exam_sets where owner_id = $1", [ada.id]);
  expect(left.rowCount).toBe(0);
});

it("brings a comment to the keeper only, and the answer to its writer", async () => {
  const [ada, bo, cy] = [await person("Ada"), await person("Bo"), await person("Cy")];
  const { roadmap, lesson } = await kept(ada.id);
  const about = { keeper: ada.id, roadmap, step: lesson, path: `/kept/x/${lesson}` };
  await expect(wish(db, bo, { ...about, body: "  " })).rejects.toThrow("invalid");
  const id = await wish(db, bo, { ...about, body: "The dose is missing." });
  expect(await openWishes(db, ada.id)).toMatchObject([
    { id, roadmap, step: lesson, author: "Bo", body: "The dose is missing." },
  ]);
  expect((await noticesOf(db, ada.id))[0]).toMatchObject({ kind: "wish", actor: "Bo" });
  const seen = async (viewer: Id | null) =>
    (await wishesAt(db, ada.id, roadmap, lesson, viewer)).length;
  expect([await seen(ada.id), await seen(bo.id), await seen(cy.id), await seen(null)]).toEqual([
    1, 1, 0, 0,
  ]);

  // Nobody else can answer it or take it back.
  expect(await closeWish(db, cy.id, id, "done")).toBe(false);
  await dropWish(db, cy.id, id);
  expect(await closeWish(db, ada.id, id, "done")).toBe(true);
  expect(await closeWish(db, ada.id, id, "declined")).toBe(false);
  expect(await openWishes(db, ada.id)).toEqual([]);
  expect((await noticesOf(db, bo.id))[0]).toMatchObject({ kind: "wishDone", actor: "Ada" });
  expect((await wishesAt(db, ada.id, roadmap, lesson, bo.id))[0]?.state).toBe("done");
});
