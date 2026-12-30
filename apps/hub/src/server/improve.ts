import {
  combine,
  compare,
  newId,
  seal,
  type Choice,
  type Clash,
  type Content,
  type Hash,
  type Id,
  type RoadmapDraft,
} from "@mindroads/format";
import { inTransaction } from "./db.ts";
import { notify } from "./notices.ts";
import {
  ShareError,
  addVersion,
  checked,
  load,
  lockRoadmap,
  nameObjects,
  read,
  share,
  type Parts,
  type Profile,
} from "./sharing.ts";

const resealed = (content: Content, change: (draft: RoadmapDraft) => RoadmapDraft) => {
  const { steps: _s, sources: _q, ...draft } = content.roadmap;
  return seal(change(draft), content.steps, content.sources);
};

/** A roadmap of one's own that begins as a copy. The original and its authors stay named. */
export const copy = async (parts: Parts, author: Profile, id: string, message: string) => {
  const found = await read(parts, id);
  if (!found) throw new ShareError("invalid");
  const { rows } = await parts.db.query<{ id: Hash }>(
    "select id from versions where roadmap_id = $1 and number = $2",
    [id, found.shown],
  );
  const content = await resealed(found.content, (draft) => ({
    ...draft,
    id: newId(),
    basedOn: { roadmapId: found.card.id, versionId: rows[0]!.id },
  }));
  return share(parts, author, content, message);
};

export const isChange = (before: Content, after: Content) => {
  const { fields, steps, sources } = compare(before, after);
  return fields.length + steps.length + sources.length > 0;
};

/**
 * The version that somebody began with. A file does not say so, but it still shares most of its
 * steps with that one. The newest wins when several are as close.
 */
const beginningOf = async ({ db, store }: Parts, id: Id, given: Content): Promise<number> => {
  const { rows } = await db.query<{ number: number; object: Hash }>(
    "select number, object from versions where roadmap_id = $1 order by number desc limit 100",
    [id],
  );
  const mine = new Set(Object.values(given.roadmap.steps));
  let best = { number: rows[0]!.number, same: -1 };
  for (const { number, object } of rows) {
    const { steps } = JSON.parse(await store.get(object)) as { steps: Record<Id, Hash> };
    const all = Object.values(steps);
    const same = all.filter((h) => mine.has(h)).length / all.length;
    if (same > best.same) best = { number, same };
  }
  return best.number;
};

const SUGGESTIONS_PER_DAY = 20;
/** Offers a change to the keeper. The file may be the roadmap itself, or a copy of it. */
export const suggest = async (
  parts: Parts,
  author: Profile,
  id: string,
  given: Content,
  message: string,
  begunWith?: number,
): Promise<Id> => {
  if (!author.name) throw new ShareError("no_name");
  const said = message.trim();
  if (!said || said.length > 500) throw new ShareError("invalid");
  const target = await read(parts, id);
  if (!target) throw new ShareError("invalid");
  if (given.roadmap.id !== id && given.roadmap.basedOn?.roadmapId !== id)
    throw new ShareError("other_roadmap");
  const { basedOn } = target.content.roadmap;
  const offered = await resealed(given, ({ basedOn: _, ...draft }) => ({
    ...draft,
    id,
    ...(basedOn ? { basedOn } : {}),
  })).catch(() => {
    throw new ShareError("invalid");
  });
  const base = begunWith ?? (await beginningOf(parts, id, offered));
  const start = await read(parts, id, base);
  if (!start || !isChange(start.content, offered)) throw new ShareError("nothing_new");
  const { root, objects } = await checked(parts.store, offered);
  const suggestion = newId();
  await inTransaction(parts.db, async (client) => {
    await client.query("select 1 from profiles where id = $1 for update", [author.id]);
    const { rows } = await client.query<{ n: number }>(
      `select count(*)::int as n from suggestions
       where author_id = $1 and created_at > now() - interval '1 day'`,
      [author.id],
    );
    if (rows[0]!.n >= SUGGESTIONS_PER_DAY) throw new ShareError("too_many");
    await nameObjects(client, objects);
    await client.query(
      `insert into suggestions (id, roadmap_id, base_number, object, message, author_id)
       values ($1, $2, $3, $4, $5, $6)`,
      [suggestion, id, base, root, said, author.id],
    );
    await notify(client, {
      to: "select keeper_id as profile_id from roadmaps where id = $1",
      values: [id],
      kind: "suggestion",
      actor: author.id,
      roadmap: id,
      path: `/road/${id}/suggestions/${suggestion}`,
      body: said,
    });
  });
  return suggestion;
};

export type State = "open" | "accepted" | "declined" | "withdrawn";
export interface SuggestionLine {
  id: Id;
  message: string;
  author: string | null;
  authorId: Id;
  state: State;
  answer: string | null;
  /** The version it became. */
  number: number | null;
  date: string;
}
type Line = Omit<SuggestionLine, "date"> & { date: Date };
const LINE = `s.id, s.message, p.name as author, s.author_id as "authorId", s.state, s.answer,
  s.number, s.created_at as date`;
const lineOf = (row: Line): SuggestionLine => ({ ...row, date: row.date.toISOString() });

export const suggestionsOf = async ({ db }: Pick<Parts, "db">, id: string) => {
  const { rows } = await db.query<Line>(
    `select ${LINE} from suggestions s join profiles p on p.id = s.author_id
     where s.roadmap_id = $1 order by s.state = 'open' desc, s.created_at desc limit 100`,
    [id],
  );
  return rows.map(lineOf);
};

export const readSuggestion = async (parts: Parts, road: string, id: string) => {
  const { rows } = await parts.db.query<Line & { base: number; object: Hash }>(
    `select ${LINE}, s.base_number as base, s.object
     from suggestions s join profiles p on p.id = s.author_id
     where s.id = $1 and s.roadmap_id = $2`,
    [id, road],
  );
  const row = rows[0];
  const start = row && (await read(parts, road, row.base));
  if (!start) return null;
  const { base: _, object, ...line } = row;
  return {
    line: lineOf(line),
    keeperId: start.keeperId,
    before: start.content,
    after: await load(parts.store, object),
  };
};

/** The name of one decision in a form. */
export const clashKey = ({ path }: Clash) => path.join("/");

/**
 * Accepts a suggestion. Changes to other places since then stay. When both sides changed the same
 * place, nothing happens until the keeper has chosen for each.
 */
export const accept = async (
  { db, store }: Parts,
  keeper: Id,
  road: string,
  id: string,
  choices: Readonly<Record<string, Choice>>,
): Promise<{ number: number } | { open: Clash[] }> =>
  inTransaction(db, async (client) => {
    const newest = await lockRoadmap(client, road);
    if (!newest || newest.keeper_id !== keeper) throw new ShareError("not_yours");
    const { rows } = await client.query<{
      object: Hash;
      base: Hash;
      message: string;
      author_id: Id;
    }>(
      `select s.object, v.object as base, s.message, s.author_id
       from suggestions s join versions v on v.roadmap_id = s.roadmap_id and v.number = s.base_number
       where s.id = $1 and s.roadmap_id = $2 and s.state = 'open'`,
      [id, road],
    );
    const row = rows[0];
    if (!row) throw new ShareError("nothing_new");
    const [base, ours, theirs] = await Promise.all([
      load(store, row.base),
      load(store, newest.object),
      load(store, row.object),
    ]);
    const { content, open } = await combine(base, ours, theirs, (c) => choices[clashKey(c)]);
    if (open.length > 0) return { open };
    const ready = await checked(store, content);
    const by = { keeper, author: row.author_id, message: row.message };
    // All of it can be there already, or the keeper chose the own side everywhere.
    const number =
      ready.root === newest.object ? newest.latest : await addVersion(client, ready, by, newest);
    await client.query(
      "update suggestions set state = 'accepted', number = $2, closed_at = now() where id = $1",
      [id, number],
    );
    await notify(client, {
      to: "select $1::text as profile_id",
      values: [row.author_id],
      kind: "accepted",
      actor: keeper,
      roadmap: road,
      path: `/road/${road}`,
      body: row.message,
    });
    return { number };
  });

/** The keeper says no and why, or the author takes it back. */
export const close = (
  { db }: Pick<Parts, "db">,
  who: Id,
  road: string,
  id: string,
  how: { state: "declined"; answer: string } | { state: "withdrawn" },
): Promise<boolean> =>
  inTransaction(db, async (client) => {
    const answer = how.state === "declined" ? how.answer.trim().slice(0, 1000) : null;
    if (answer === "") return false;
    const { rows } = await client.query<{ author_id: Id }>(
      `update suggestions s set state = $4, answer = $5, closed_at = now()
       from roadmaps r where r.id = s.roadmap_id and s.id = $1 and s.roadmap_id = $2
         and s.state = 'open'
         and case when $4 = 'declined' then r.keeper_id else s.author_id end = $3
       returning s.author_id`,
      [id, road, who, how.state, answer],
    );
    if (!rows[0]) return false;
    if (answer !== null)
      await notify(client, {
        to: "select $1::text as profile_id",
        values: [rows[0].author_id],
        kind: "declined",
        actor: who,
        roadmap: road,
        path: `/road/${road}/suggestions/${id}`,
        body: answer,
      });
    return true;
  });

/** Everybody whose work is in it, the one with the most versions first. */
export const authorsOf = async ({ db }: Pick<Parts, "db">, id: string): Promise<string[]> => {
  const { rows } = await db.query<{ name: string }>(
    `select p.name from versions v join profiles p on p.id = v.author_id
     where v.roadmap_id = $1 and p.name is not null
     group by p.id, p.name order by count(*) desc, min(v.number)`,
    [id],
  );
  return rows.map((r) => r.name);
};
