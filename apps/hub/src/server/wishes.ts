import { newId, type Id } from "@mindroads/format";
import { inTransaction, type Database } from "./db.ts";
import { notify } from "./notices.ts";
import { ShareError, type Profile } from "./sharing.ts";

/** Stands where a lesson would, for a comment on the whole roadmap. */
export const WHOLE = "";
/**
 * What a reader would change in a lesson or in the whole roadmap, in their own words. Only the reader and the keeper see it.
 * The keeper takes it over in the app, where a model can write the new lesson.
 */
export interface Wish {
  id: Id;
  roadmap: string;
  /** WHOLE when it is about all of it. */
  step: Id;
  author: string | null;
  body: string;
  date: string;
  state: "open" | "done" | "declined";
}
export const MOST_WISH = 2000;
const PER_HOUR = 30;
const MOST_OPEN = 500;

type Row = Omit<Wish, "date"> & { date: Date };
const FIELDS = `w.id, w.roadmap_id as roadmap, w.step_id as step, p.name as author, w.body,
  w.created_at as date, w.state`;
const plain = (rows: Row[]): Wish[] => rows.map((r) => ({ ...r, date: r.date.toISOString() }));

export const wish = async (
  db: Database,
  author: Profile,
  given: { keeper: Id; roadmap: string; step: Id; body: string; path: string },
): Promise<Id> => {
  if (!author.name) throw new ShareError("no_name");
  const body = given.body.normalize("NFC").trim();
  if (!body || body.length > MOST_WISH) throw new ShareError("invalid");
  const id = newId();
  await inTransaction(db, async (client) => {
    await client.query("select 1 from profiles where id = $1 for update", [author.id]);
    const { rows } = await client.query<{ mine: number; open: number }>(
      `select (select count(*)::int from wishes
           where author_id = $1 and created_at > now() - interval '1 hour') as mine,
         (select count(*)::int from wishes where keeper_id = $2 and state = 'open') as open`,
      [author.id, given.keeper],
    );
    if (rows[0]!.mine >= PER_HOUR || rows[0]!.open >= MOST_OPEN) throw new ShareError("too_many");
    await client.query(
      `insert into wishes (id, keeper_id, roadmap_id, step_id, author_id, body, path)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [id, given.keeper, given.roadmap, given.step, author.id, body, given.path],
    );
    await notify(client, {
      to: "select $1::text as profile_id",
      values: [given.keeper],
      kind: "wish",
      actor: author.id,
      path: `${given.path}#wishes`,
      body,
    });
  });
  return id;
};

/** Under a lesson: all of them for its keeper, and for others only their own. */
export const wishesAt = async (
  db: Database,
  keeper: Id,
  roadmap: string,
  step: string,
  viewer: Id | null,
): Promise<Wish[]> => {
  if (!viewer) return [];
  const { rows } = await db.query<Row>(
    `select ${FIELDS} from wishes w join profiles p on p.id = w.author_id
     where w.keeper_id = $1 and w.roadmap_id = $2 and w.step_id = $3 and $4 in ($1, w.author_id)
     order by w.created_at desc limit 100`,
    [keeper, roadmap, step, viewer],
  );
  return plain(rows);
};
/** For the app of the keeper. */
export const openWishes = async (db: Database, keeper: Id): Promise<Wish[]> => {
  const { rows } = await db.query<Row>(
    `select ${FIELDS} from wishes w join profiles p on p.id = w.author_id
     where w.keeper_id = $1 and w.state = 'open' order by w.created_at limit ${MOST_OPEN}`,
    [keeper],
  );
  return plain(rows);
};
/** The keeper says what became of it, and the reader hears it. */
export const closeWish = (db: Database, keeper: Id, id: string, state: "done" | "declined") =>
  inTransaction(db, async (client) => {
    const { rows } = await client.query<{ to: Id; path: string; body: string }>(
      `update wishes set state = $3, closed_at = now()
       where id = $1 and keeper_id = $2 and state = 'open'
       returning author_id as to, path, body`,
      [id, keeper, state],
    );
    const found = rows[0];
    if (!found) return false;
    await notify(client, {
      to: "select $1::text as profile_id",
      values: [found.to],
      kind: state === "done" ? "wishDone" : "wishDeclined",
      actor: keeper,
      path: found.path,
      body: found.body,
    });
    return true;
  });
export const dropWish = async (db: Database, author: Id, id: string) => {
  await db.query("delete from wishes where id = $1 and author_id = $2", [id, author]);
};
