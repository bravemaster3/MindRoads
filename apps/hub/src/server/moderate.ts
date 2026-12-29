import type { Id } from "@mindroads/format";
import { inTransaction, type Database } from "./db.ts";
import { notify } from "./notices.ts";
import type { Reason } from "./sharing.ts";

export interface Report {
  id: Id;
  reason: Reason;
  details: string;
  date: string;
  roadmap: Id;
  title: string;
  /** The words of a comment, when the report is about one. */
  comment: string | null;
  commentPath: string | null;
}
export const openReports = async (db: Database): Promise<Report[]> => {
  const { rows } = await db.query<Omit<Report, "date"> & { date: Date }>(
    `select x.id, x.reason, x.details, x.created_at as date, r.id as roadmap, r.title,
       c.body as comment, '/road/' || r.id || '/' || c.step_id || '#c-' || c.id as "commentPath"
     from reports x join roadmaps r on r.id = x.roadmap_id left join comments c on c.id = x.comment_id
     where x.closed_at is null order by x.reason = 'illegal' desc, x.created_at limit 200`,
  );
  return rows.map((r) => ({ ...r, date: r.date.toISOString() }));
};
export const removed = async (db: Database) => {
  const { rows } = await db.query<{
    id: Id;
    title: string;
    reason: string;
    objection: string | null;
  }>(
    `select id, title, removed_reason as reason, objection from roadmaps
     where removed_at is not null order by objection is null, removed_at desc limit 200`,
  );
  return rows;
};

/** One decision for a report. Removing needs words, because the person is told why (DSA, 17). */
export const decide = (
  db: Database,
  moderator: Id,
  report: string,
  how: { remove: boolean; words: string },
): Promise<{ email: string | null; removed: boolean } | null> =>
  inTransaction(db, async (client) => {
    const words = how.words.trim().slice(0, 2000);
    if (how.remove && !words) return null;
    const { rows } = await client.query<{
      roadmap_id: Id;
      comment_id: Id | null;
      email: string | null;
    }>(
      `update reports set closed_at = now(), decided_by = $2, decision = $3
       where id = $1 and closed_at is null returning roadmap_id, comment_id, email`,
      [report, moderator, how.remove ? `removed: ${words}` : `kept: ${words}`],
    );
    const found = rows[0];
    if (!found) return null;
    const { roadmap_id: road, comment_id: comment, email } = found;
    if (!how.remove) return { email, removed: false };
    if (comment)
      await client.query("update comments set gone = 'moderator' where id = $1", [comment]);
    else
      await client.query(
        "update roadmaps set removed_at = now(), removed_reason = $2, objection = null where id = $1",
        [road, words],
      );
    await notify(client, {
      to: comment
        ? "select author_id as profile_id from comments where id = $1"
        : "select keeper_id as profile_id from roadmaps where id = $1",
      values: [comment ?? road],
      kind: "removed",
      actor: null,
      roadmap: road,
      path: "/account",
      body: words,
    });
    return { email, removed: true };
  });

export const putBack = (db: Database, road: string): Promise<boolean> =>
  inTransaction(db, async (client) => {
    const { rowCount } = await client.query(
      `update roadmaps set removed_at = null, removed_reason = null, objection = null
       where id = $1 and removed_at is not null`,
      [road],
    );
    if (rowCount !== 1) return false;
    await notify(client, {
      to: "select keeper_id as profile_id from roadmaps where id = $1",
      values: [road],
      kind: "back",
      actor: null,
      roadmap: road,
      path: `/road/${road}`,
      body: "",
    });
    return true;
  });

/** What was removed from a keeper, and the way to object. */
export const removedFrom = async (db: Database, keeper: Id) => {
  const { rows } = await db.query<{
    id: Id;
    title: string;
    reason: string;
    objection: string | null;
  }>(
    `select id, title, removed_reason as reason, objection from roadmaps
     where keeper_id = $1 and removed_at is not null`,
    [keeper],
  );
  return rows;
};
export const object = async (db: Database, keeper: Id, road: string, words: string) => {
  const { rowCount } = await db.query(
    `update roadmaps set objection = $3
     where id = $1 and keeper_id = $2 and removed_at is not null and objection is null`,
    [road, keeper, words.trim().slice(0, 2000)],
  );
  return rowCount === 1;
};

/** To everybody who said that they want news. The mails follow with the others. */
export const tellNews = async (db: Database, words: string): Promise<number> => {
  const { rowCount } = await notify(db, {
    to: "select id as profile_id from profiles where mail_news and user_id is not null",
    values: [],
    kind: "news",
    actor: null,
    path: "",
    body: words,
  });
  return rowCount ?? 0;
};
