import {
  canonicalJson,
  contentProblems,
  hashOf,
  newId,
  Roadmap,
  Source,
  Step,
  Version,
  type Content,
  type Hash,
  type Id,
} from "@mindroads/format";
import type { PoolClient } from "pg";
import { inTransaction, type Database } from "./db.ts";
import { asVector, type Meaning } from "./meaning.ts";
import { notify } from "./notices.ts";
import type { Store } from "./store.ts";

/** What went wrong, as a key. The words for it are in packages/i18n. */
export type ShareProblem =
  "not_yours" | "other_roadmap" | "removed" | "nothing_new" | "too_many" | "invalid" | "no_name";
export class ShareError extends Error {
  readonly problem: ShareProblem;
  constructor(problem: ShareProblem) {
    super(problem);
    this.name = "ShareError";
    this.problem = problem;
  }
}

export interface Profile {
  id: Id;
  name: string | null;
  /** The language of the mails. */
  locale?: string;
}
export interface Card {
  id: Id;
  title: string;
  summary: string;
  language: string;
  level: "starter" | "intermediate" | "advanced";
  category: string;
  hours: number;
  steps: number;
  keeper: string | null;
  version: number;
  updated: string;
}
export interface VersionLine {
  number: number;
  message: string;
  author: string | null;
  date: string;
}

export const LIMIT_PER_DAY = 20;
const PAGE = 24;

export const profileOf = async (db: Database, user: string): Promise<Profile> => {
  // Two requests at the same time still make one profile.
  await db.query(
    "insert into profiles (id, user_id) values ($1, $2) on conflict (user_id) do nothing",
    [newId(), user],
  );
  const { rows } = await db.query<Profile>(
    "select id, name, locale from profiles where user_id = $1",
    [user],
  );
  return rows[0]!;
};
export const cleanName = (name: string): string | null => {
  // Control and invisible characters could make one name look like another.
  const clean = name
    .normalize("NFC")
    .replace(/[\p{C}\s]+/gu, " ")
    .trim();
  return clean.length >= 2 && clean.length <= 60 ? clean : null;
};
export const setName = (db: Database, profile: Id, name: string) =>
  db.query("update profiles set name = $2 where id = $1", [profile, name]);

const wordsOf = ({ title, summary, outcomes, tags }: Roadmap) =>
  [title, summary, ...outcomes, ...tags.map((t) => t.label)].join("\n");

export interface Parts {
  db: Database;
  store: Store;
}
export interface Checked {
  roadmap: Roadmap;
  root: Hash;
  objects: Map<Hash, string>;
}
/**
 * Everything is checked again here, because the sender may be anybody. Only what the format knows
 * gets in, so nothing about a learner can. What is fine is stored.
 */
export const checked = async (store: Store, given: Content): Promise<Checked> => {
  const parsed = Roadmap.safeParse(given.roadmap);
  const steps = Object.values(given.steps).map((s) => Step.safeParse(s));
  const sources = Object.values(given.sources).map((s) => Source.safeParse(s));
  if (!parsed.success || [...steps, ...sources].some((x) => !x.success))
    throw new ShareError("invalid");
  const roadmap = parsed.data;
  if ((await contentProblems(given)).length > 0) throw new ShareError("invalid");
  const root = await hashOf(roadmap);
  const objects = new Map<Hash, string>([[root, canonicalJson(roadmap)]]);
  for (const kind of ["steps", "sources"] as const)
    for (const [id, hash] of Object.entries(roadmap[kind]))
      objects.set(hash, canonicalJson(given[kind][id]));
  // First the content, then the row that names it. The other way round could name nothing.
  await Promise.all([...objects].map(([hash, text]) => store.put(hash, text)));
  return { roadmap, root, objects };
};
/** The objects as rows, so that others can point at them. */
export const nameObjects = (client: PoolClient, objects: Map<Hash, string>) =>
  client.query(
    `insert into objects (hash, size)
     select * from unnest($1::text[], $2::int[]) on conflict do nothing`,
    [[...objects.keys()], [...objects.values()].map((text) => Buffer.byteLength(text))],
  );

export interface Newest {
  keeper_id: Id;
  latest: number;
  object: Hash;
  version: Hash;
  removed: boolean;
}
/** Nobody else can change this roadmap until the transaction ends. */
export const lockRoadmap = async (client: PoolClient, id: string): Promise<Newest | undefined> => {
  await client.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [id]);
  const { rows } = await client.query<Newest>(
    `select r.keeper_id, r.latest, v.object, v.id as version, r.removed_at is not null as removed
     from roadmaps r join versions v on v.roadmap_id = r.id and v.number = r.latest
     where r.id = $1`,
    [id],
  );
  return rows[0];
};

/** The next version, after the caller has locked the roadmap and checked who may do this. */
export const addVersion = async (
  client: PoolClient,
  { roadmap, root, objects }: Checked,
  by: { keeper: Id; author: Id; message: string },
  before: Newest | undefined,
): Promise<number> => {
  const number = (before?.latest ?? 0) + 1;
  const version = Version.safeParse({
    roadmapId: roadmap.id,
    parents: before ? [before.version] : [],
    roadmap: root,
    message: by.message.trim(),
    author: by.author,
    date: new Date().toISOString(),
  } satisfies Version);
  if (!version.success) throw new ShareError("invalid");
  await nameObjects(client, objects);
  await client.query(
    `insert into roadmaps
       (id, keeper_id, title, summary, language, level, category, hours, steps, words, latest,
        based_on)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
       (select id from roadmaps where id = $12 and id <> $1))
     on conflict (id) do update set
       title = excluded.title, summary = excluded.summary, language = excluded.language,
       level = excluded.level, category = excluded.category, hours = excluded.hours,
       steps = excluded.steps,
       meaning = case when roadmaps.words = excluded.words then roadmaps.meaning end,
       words = excluded.words, latest = excluded.latest,
       updated_at = now(), withdrawn_at = null`,
    [
      roadmap.id,
      by.keeper,
      roadmap.title,
      roadmap.summary,
      roadmap.language,
      roadmap.level,
      roadmap.category,
      roadmap.estimatedHours,
      Object.keys(roadmap.steps).length,
      wordsOf(roadmap),
      number,
      roadmap.basedOn?.roadmapId ?? null,
    ],
  );
  const id = await hashOf(version.data);
  await client.query(
    `insert into versions (id, roadmap_id, number, object, message, author_id, created_at)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [id, roadmap.id, number, root, version.data.message, by.author, version.data.date],
  );
  await client.query(
    "insert into version_objects (version_id, hash) select $1, unnest($2::text[])",
    [id, [...objects.keys()]],
  );
  if (before)
    await notify(client, {
      to: `select profile_id from companions where roadmap_id = $1`,
      values: [roadmap.id],
      kind: "version",
      actor: by.author,
      roadmap: roadmap.id,
      path: `/road/${roadmap.id}/changes?from=${before.latest}&to=${number}`,
      body: version.data.message,
    });
  return number;
};

/** Makes a roadmap public, or adds a version to it. */
export const share = async (
  { db, store }: Parts,
  author: Profile,
  given: Content,
  message: string,
): Promise<{ id: Id; number: number }> => {
  if (!author.name) throw new ShareError("no_name");
  const content = await checked(store, given);
  const { roadmap, root } = content;
  return inTransaction(db, async (client) => {
    // One at a time for each person and each roadmap, so that limits and numbers hold.
    await client.query("select 1 from profiles where id = $1 for update", [author.id]);
    const before = await lockRoadmap(client, roadmap.id);
    const today = await client.query<{ n: number }>(
      `select count(*)::int as n from versions
       where author_id = $1 and created_at > now() - interval '1 day'`,
      [author.id],
    );
    if (today.rows[0]!.n >= LIMIT_PER_DAY) throw new ShareError("too_many");
    if (before && before.keeper_id !== author.id) throw new ShareError("not_yours");
    if (before?.removed) throw new ShareError("removed");
    if (before?.object === root) {
      // Sharing the same again brings back what the keeper took down.
      const back = await client.query(
        "update roadmaps set withdrawn_at = null where id = $1 and withdrawn_at is not null",
        [roadmap.id],
      );
      if (back.rowCount) return { id: roadmap.id, number: before.latest };
      throw new ShareError("nothing_new");
    }
    const by = { keeper: author.id, author: author.id, message };
    return { id: roadmap.id, number: await addVersion(client, content, by, before) };
  });
};

/** On the hub: neither taken down by its keeper nor removed by a moderator. */
const VISIBLE = "r.withdrawn_at is null and r.removed_at is null";
const CARD = `r.id, r.title, r.summary, r.language, r.level, r.category, r.hours, r.steps,
  p.name as keeper, r.latest as version, r.updated_at as updated`;
type Row = Omit<Card, "updated"> & { updated: Date };
const cardOf = (row: Row): Card => ({ ...row, updated: row.updated.toISOString() });

/** Words of the roadmap, and words that look nearly the same, so that a typing error still finds. */
/**
 * How close a meaning must be (measured in meaning.test.ts), and how much further than the closest
 * one it may be. Even strangers get 0.8 from this model.
 */
const CLOSE = 0.825;
const BESIDE = 0.02;
/** What has the words comes first, then what only means the same, also in another language. */
export const search = async (
  db: Database,
  { query = "", page = 0 }: { query?: string; page?: number },
  meaning?: Meaning,
): Promise<{ cards: Card[]; more: boolean }> => {
  const text = query.trim().slice(0, 200);
  const wanted = text && meaning ? asVector(await meaning.of("query", text)) : null;
  const { rows } = await db.query<Row>(
    `select ${CARD} from (
       select id, words_match, rank, near, max(near) over () as nearest from (
         select r.id,
           (r.search @@ websearch_to_tsquery('simple', $1)
             or word_similarity($1, r.words) > 0.5) as words_match,
           ts_rank(r.search, websearch_to_tsquery('simple', $1))
             + word_similarity($1, r.title) as rank,
           1 - (r.meaning <=> $4::vector) as near
         from roadmaps r where ${VISIBLE}) x) f
     join roadmaps r on r.id = f.id join profiles p on p.id = r.keeper_id
     where $1 = '' or f.words_match or (f.near > ${CLOSE} and f.near > f.nearest - ${BESIDE})
     order by case when $1 = '' then 0 when f.words_match then 1 + f.rank
         else coalesce(f.near, 0) end desc,
       r.updated_at desc, r.id
     limit $2 offset $3`,
    [text, PAGE + 1, PAGE * page, wanted],
  );
  return { cards: rows.slice(0, PAGE).map(cardOf), more: rows.length > PAGE };
};

export const sharedBy = async (db: Database, profile: Id): Promise<Card[]> => {
  const { rows } = await db.query<Row>(
    `select ${CARD} from roadmaps r join profiles p on p.id = r.keeper_id
     where r.keeper_id = $1 and ${VISIBLE} order by r.updated_at desc`,
    [profile],
  );
  return rows.map(cardOf);
};

/** Checked when it came in, and the name is the hash of what is inside. */
export const load = async (store: Store, root: Hash): Promise<Content> => {
  const one = async <T>(hash: Hash) => JSON.parse(await store.get(hash)) as T;
  const all = async <T>(hashes: Record<Id, Hash>) =>
    Object.fromEntries(
      await Promise.all(
        Object.entries(hashes).map(async ([key, hash]) => [key, await one<T>(hash)] as const),
      ),
    );
  const roadmap = await one<Roadmap>(root);
  const [steps, sources] = await Promise.all([
    all<Step>(roadmap.steps),
    all<Source>(roadmap.sources),
  ]);
  return { roadmap, steps, sources };
};

export interface Shared {
  card: Card;
  keeperId: Id;
  versions: VersionLine[];
  content: Content;
  /** The version that `content` is. */
  shown: number;
  /** The one it was copied from, while that is still here. */
  origin: { id: Id; title: string } | null;
  /** How many people learn it together. */
  companions: number;
}
/** Nothing when there is no such roadmap or version, or when it was taken down. */
export const read = async (
  { db, store }: { db: Database; store: Store },
  id: string,
  number?: number,
): Promise<Shared | null> => {
  const found = await db.query<
    Row & { keeperId: Id; companions: number; origin: Shared["origin"] }
  >(
    `select ${CARD}, r.keeper_id as "keeperId",
       (select count(*)::int from companions c where c.roadmap_id = r.id) as companions,
       (select json_build_object('id', o.id, 'title', o.title) from roadmaps o
        where o.id = r.based_on and o.withdrawn_at is null and o.removed_at is null) as origin
     from roadmaps r join profiles p on p.id = r.keeper_id
     where r.id = $1 and ${VISIBLE}`,
    [id],
  );
  const row = found.rows[0];
  if (!row) return null;
  const { rows } = await db.query<Omit<VersionLine, "date"> & { date: Date; object: Hash }>(
    `select v.number, v.message, v.object, p.name as author, v.created_at as date
     from versions v join profiles p on p.id = v.author_id
     where v.roadmap_id = $1 order by v.number desc`,
    [id],
  );
  const version = rows.find((v) => v.number === (number ?? row.version));
  if (!version) return null;
  const { keeperId, companions, origin, ...card } = row;
  return {
    card: cardOf(card),
    keeperId,
    versions: rows.map(({ object: _, date, ...v }) => ({ ...v, date: date.toISOString() })),
    content: await load(store, version.object),
    shown: version.number,
    origin,
    companions,
  };
};

/** The keeper takes it off the hub. The versions stay, so that sharing it again continues them. */
export const withdraw = async (db: Database, profile: Id, id: string): Promise<boolean> => {
  const { rowCount } = await db.query(
    `update roadmaps set withdrawn_at = now()
     where id = $1 and keeper_id = $2 and withdrawn_at is null`,
    [id, profile],
  );
  return rowCount === 1;
};

export const REASONS = ["illegal", "wrong", "copied", "harmful", "other"] as const;
export type Reason = (typeof REASONS)[number];
/** Works without an account. Returns the number that the reporter can refer to. */
export const report = async (
  db: Database,
  given: {
    roadmap: string;
    reason: Reason;
    details: string;
    email?: string | undefined;
    comment?: string | undefined;
  },
): Promise<Id> => {
  const id = newId();
  await db.query(
    "insert into reports (id, roadmap_id, reason, details, email, comment_id) values ($1, $2, $3, $4, $5, (select id from comments where id = $6 and roadmap_id = $2))",
    [id, given.roadmap, given.reason, given.details, given.email ?? null, given.comment ?? null],
  );
  return id;
};

/** Before an account is deleted: the name goes, what was shared stays under its licence. */
export const forgetName = async (db: Database, user: string) => {
  const mine = "(select id from profiles where user_id = $1)";
  await db.query(`delete from companions where profile_id = ${mine}`, [user]);
  await db.query(`delete from notices where profile_id = ${mine}`, [user]);
  // What only they saw goes with them, and their apps are signed out.
  for (const table of ["kept", "app_links", "app_keys"])
    await db.query(`delete from ${table} where profile_id = ${mine}`, [user]);
  // The exams are not under the licence of the roadmap, so the shared ones go too.
  await db.query(`delete from exam_sets where owner_id = ${mine}`, [user]);
  await db.query(`delete from wishes where ${mine} in (author_id, keeper_id)`, [user]);
  await db.query(
    `update profiles set name = null, mail_direct = false, mail_weekly = false, mail_news = false
     where user_id = $1`,
    [user],
  );
};
