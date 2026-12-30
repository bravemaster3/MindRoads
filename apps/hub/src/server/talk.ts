import { newId, type Id } from "@mindroads/format";
import { inTransaction, type Database } from "./db.ts";
import { notify } from "./notices.ts";
import { ShareError, type Profile } from "./sharing.ts";

export interface Comment {
  id: Id;
  author: string | null;
  authorId: Id;
  body: string;
  date: string;
  /** The version of the roadmap it was written about. */
  number: number;
  /** "author" when they took it back, "moderator" when it was removed. The words are then gone. */
  gone: string | null;
}
export interface Thread extends Comment {
  solvedBy: Id | null;
  replies: Comment[];
}

type Row = Omit<Thread, "date" | "replies"> & { date: Date; thread: Id | null };
export const threadsOf = async (db: Database, road: Id, step: Id): Promise<Thread[]> => {
  const { rows } = await db.query<Row>(
    `select c.id, p.name as author, c.author_id as "authorId", c.number, c.gone,
       case when c.gone is null then c.body else '' end as body,
       c.created_at as date, c.thread_id as thread, c.solved_by as "solvedBy"
     from comments c join profiles p on p.id = c.author_id
     where c.roadmap_id = $1 and c.step_id = $2 order by c.created_at, c.id limit 1000`,
    [road, step],
  );
  const plain = ({ thread: _t, solvedBy: _s, date, ...c }: Row): Comment => ({
    ...c,
    date: date.toISOString(),
  });
  return (
    rows
      .filter((r) => r.thread === null)
      .map((r) => ({
        ...plain(r),
        solvedBy: r.solvedBy,
        replies: rows.filter((x) => x.thread === r.id).map(plain),
      }))
      // An empty place is of use only when something hangs on it.
      .filter((x) => !x.gone || x.replies.some((y) => !y.gone))
      .reverse()
  );
};
/** How many questions each lesson has, for the map and the list. */
export const questionCounts = async (db: Database, road: Id): Promise<Record<Id, number>> => {
  const { rows } = await db.query<{ step_id: Id; n: number }>(
    `select step_id, count(*)::int as n from comments
     where roadmap_id = $1 and thread_id is null and gone is null group by step_id`,
    [road],
  );
  return Object.fromEntries(rows.map((r) => [r.step_id, r.n]));
};

const PER_HOUR = 20;
export const MOST_LETTERS = 4000;
/** A question about a lesson, or a reply when `thread` is given. */
export const say = async (
  db: Database,
  author: Profile,
  given: { road: Id; step: Id; number: number; body: string; thread?: string | undefined },
): Promise<Id> => {
  if (!author.name) throw new ShareError("no_name");
  const body = given.body.normalize("NFC").trim();
  if (!body || body.length > MOST_LETTERS) throw new ShareError("invalid");
  const id = newId();
  await inTransaction(db, async (client) => {
    await client.query("select 1 from profiles where id = $1 for update", [author.id]);
    const { rows } = await client.query<{ n: number }>(
      `select count(*)::int as n from comments
       where author_id = $1 and created_at > now() - interval '1 hour'`,
      [author.id],
    );
    if (rows[0]!.n >= PER_HOUR) throw new ShareError("too_many");
    const added = await client.query(
      given.thread
        ? `insert into comments (id, roadmap_id, step_id, author_id, body, number, thread_id)
           select $1, $2, $3, $4, $5, $6, c.id from comments c
           where c.id = $7 and c.roadmap_id = $2 and c.step_id = $3 and c.thread_id is null`
        : `insert into comments (id, roadmap_id, step_id, author_id, body, number)
           values ($1, $2, $3, $4, $5, $6)`,
      [
        id,
        given.road,
        given.step,
        author.id,
        body,
        given.number,
        ...(given.thread ? [given.thread] : []),
      ],
    );
    if (added.rowCount !== 1) throw new ShareError("invalid");
    await notify(client, {
      to: given.thread
        ? "select author_id as profile_id from comments where id = $1 or thread_id = $1"
        : "select keeper_id as profile_id from roadmaps where id = $1",
      values: [given.thread ?? given.road],
      kind: given.thread ? "reply" : "question",
      actor: author.id,
      roadmap: given.road,
      path: `/road/${given.road}/${given.step}#c-${id}`,
      body,
    });
  });
  return id;
};

/** The person who asked, or the keeper, says which reply answered it. */
export const solve = (db: Database, who: Id, reply: string): Promise<boolean> =>
  inTransaction(db, async (client) => {
    const { rows } = await client.query<{ to: Id; road: Id; step: Id }>(
      `update comments q set solved_by = a.id
       from comments a, roadmaps r
       where a.id = $1 and q.id = a.thread_id and r.id = q.roadmap_id and a.gone is null
         and q.solved_by is distinct from a.id and $2 in (q.author_id, r.keeper_id)
       returning a.author_id as to, q.roadmap_id as road, q.step_id as step`,
      [reply, who],
    );
    const found = rows[0];
    if (!found) return false;
    await notify(client, {
      to: "select $1::text as profile_id",
      values: [found.to],
      kind: "solved",
      actor: who,
      roadmap: found.road,
      path: `/road/${found.road}/${found.step}#c-${reply}`,
      body: "",
    });
    return true;
  });

export const takeBack = async (db: Database, who: Id, comment: string): Promise<boolean> => {
  const { rowCount } = await db.query(
    "update comments set gone = 'author', body = '' where id = $1 and author_id = $2 and gone is null",
    [comment, who],
  );
  return rowCount === 1;
};

/** Learning together: the others see a number, never who. */
export const isAlong = async (db: Database, profile: Id, road: Id): Promise<boolean> => {
  const { rowCount } = await db.query(
    "select 1 from companions where profile_id = $1 and roadmap_id = $2",
    [profile, road],
  );
  return rowCount === 1;
};
export const goAlong = (db: Database, profile: Id, road: Id, along: boolean) =>
  db.query(
    along
      ? "insert into companions (profile_id, roadmap_id) values ($1, $2) on conflict do nothing"
      : "delete from companions where profile_id = $1 and roadmap_id = $2",
    [profile, road],
  );
export const alongWith = async (db: Database, profile: Id) => {
  const { rows } = await db.query<{ id: Id; title: string }>(
    `select r.id, r.title from companions c join roadmaps r on r.id = c.roadmap_id
     where c.profile_id = $1 and r.withdrawn_at is null and r.removed_at is null
     order by c.created_at desc`,
    [profile],
  );
  return rows;
};
