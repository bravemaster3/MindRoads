import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { newId } from "@mindroads/format";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openAccounts } from "./auth.ts";
import { settingsFrom } from "./config.ts";
import { migrate, openDatabase, type Database } from "./db.ts";
import { fillMeanings, openMeaning, type Meaning } from "./meaning.ts";
import { search } from "./sharing.ts";
import { smallDatabase } from "./testing.ts";

const folder = fileURLToPath(new URL("../../../../.cache/meaning", import.meta.url));
const ROADS = [
  "Piano for beginners: first songs with two hands",
  "Kunskapsprovet: medicinska akuttillstånd och diagnostik för läkare",
  "Electronics: volts, currents and circuits",
  "Baking sourdough bread at home",
  "Orbits: how satellites move around the Earth",
  "Python for geospatial analysis and web maps",
  "Histoire de la Révolution française",
];

/** Needs the model: `pnpm get:meaning`. */
describe.skipIf(!existsSync(`${folder}/model_quantized.onnx`))("search in meaning", () => {
  let db: Database;
  let meaning: Meaning;
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const [base, opened] = await Promise.all([smallDatabase(), openMeaning(folder)]);
    meaning = opened;
    db = openDatabase(base.url, 1);
    stop = async () => {
      await db.end();
      await base.stop();
    };
    const settings = settingsFrom({
      HUB_URL: "http://localhost:3000",
      DATABASE_URL: base.url,
      CONTENT_DIR: folder,
      SESSION_SECRET: "a secret that is only for the tests",
      CONTACT_NAME: "Tests",
      CONTACT_EMAIL: "hub@example.org",
      GOOGLE_CLIENT_ID: "x",
      GOOGLE_CLIENT_SECRET: "y",
    });
    await migrate(db, openAccounts(settings, db).migrate);
    await db.query("insert into profiles (id, name) values ('k', 'Kim')");
    for (const title of ROADS)
      await db.query(
        `insert into roadmaps (id, keeper_id, title, summary, language, level, category, hours,
           steps, words, latest) values ($1, 'k', $2, '', 'en', 'beginner', 'x', 1, 1, $2, 1)`,
        [newId(), title],
      );
    expect(await fillMeanings(db, meaning)).toBe(ROADS.length);
    expect(await fillMeanings(db, meaning)).toBe(0);
  }, 90_000);
  afterAll(() => stop());

  it.each([
    ["apprendre le piano", 0],
    ["examen de médecine suédois", 1],
    ["medical exam for doctors", 1],
    ["faire du pain", 3],
    ["bröd", 3],
    ["cartes en ligne avec Python", 5],
    ["French revolution", 6],
  ])("finds %s first", async (query, at) => {
    const { cards } = await search(db, { query }, meaning);
    expect(cards[0]?.title).toBe(ROADS[at]);
    expect(cards.length).toBeLessThanOrEqual(2);
  });
  it.each(["tax law in Brazil", "skiing", "asdf qwer"])(
    "does not offer anything for %s",
    async (query) => {
      expect((await search(db, { query }, meaning)).cards).toEqual([]);
    },
  );
});
