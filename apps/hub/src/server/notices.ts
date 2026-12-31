import { APP_NAME, createTranslator } from "@mindroads/i18n";
import { newId, type Id } from "@mindroads/format";
import type { PoolClient } from "pg";
import type { Database } from "./db.ts";
import type { Post } from "./mail.ts";
import { every } from "./rounds.ts";

/** What people hear about. The words for each are in packages/i18n, under hub.notice. */
export const KINDS = [
  "question",
  "reply",
  "solved",
  "suggestion",
  "accepted",
  "declined",
  "version",
  "removed",
  "back",
  "wish",
  "wishDone",
  "wishDeclined",
  "news",
] as const;
export type Kind = (typeof KINDS)[number];

export interface Notice {
  id: Id;
  kind: Kind;
  actor: string | null;
  title: string | null;
  path: string;
  body: string;
  date: string;
  read: boolean;
}

/**
 * Tells the people that a query finds, except the one who did it. It belongs to the change itself:
 * both happen, or neither.
 */
export const notify = (
  client: Pick<PoolClient, "query">,
  given: {
    /** A query of our own that gives profile ids, with its values from $1 on. */
    to: string;
    values: readonly unknown[];
    kind: Kind;
    actor: Id | null;
    roadmap?: Id;
    path: string;
    body: string;
  },
) => {
  const n = given.values.length;
  return client.query(
    `insert into notices (id, profile_id, kind, actor_id, roadmap_id, path, body)
     select $${n + 1} || '-' || who.profile_id, who.profile_id, $${n + 2}, $${n + 3}, $${n + 4},
       $${n + 5}, $${n + 6}
     from (select distinct x.profile_id from (${given.to}) x) who
     where who.profile_id is distinct from $${n + 3}::text`,
    [
      ...given.values,
      newId(),
      given.kind,
      given.actor,
      given.roadmap ?? null,
      given.path,
      given.body.slice(0, given.kind === "news" ? 5000 : 300),
    ],
  );
};

type Row = Omit<Notice, "date"> & { date: Date };
const FIELDS = `n.id, n.kind, a.name as actor, r.title, n.path, n.body, n.created_at as date,
  n.read_at is not null as read`;
const TABLES = `notices n left join profiles a on a.id = n.actor_id
  left join roadmaps r on r.id = n.roadmap_id`;
export const noticesOf = async (db: Database, profile: Id): Promise<Notice[]> => {
  const { rows } = await db.query<Row>(
    `select ${FIELDS} from ${TABLES} where n.profile_id = $1 order by n.created_at desc limit 50`,
    [profile],
  );
  return rows.map((r) => ({ ...r, date: r.date.toISOString() }));
};
export const unread = async (db: Database, profile: Id): Promise<number> => {
  const { rows } = await db.query<{ n: number }>(
    "select count(*)::int as n from notices where profile_id = $1 and read_at is null",
    [profile],
  );
  return rows[0]!.n;
};
export const markRead = (db: Database, profile: Id) =>
  db.query("update notices set read_at = now() where profile_id = $1 and read_at is null", [
    profile,
  ]);

export const MAIL_CHOICES = ["direct", "weekly", "news"] as const;
export type MailChoice = (typeof MAIL_CHOICES)[number];
export const mailChoices = async (db: Database, profile: Id) => {
  const { rows } = await db.query<Record<MailChoice, boolean>>(
    `select mail_direct as direct, mail_weekly as weekly, mail_news as news
     from profiles where id = $1`,
    [profile],
  );
  return rows[0]!;
};
export const chooseMail = (db: Database, profile: Id, wanted: Record<MailChoice, boolean>) =>
  db.query("update profiles set mail_direct = $2, mail_weekly = $3, mail_news = $4 where id = $1", [
    profile,
    wanted.direct,
    wanted.weekly,
    wanted.news,
  ]);
/** From the link in a mail, without signing in. */
export const stopMail = async (db: Database, key: string): Promise<boolean> => {
  const { rowCount } = await db.query(
    `update profiles set mail_direct = false, mail_weekly = false, mail_news = false
     where mail_key = $1`,
    [key],
  );
  return rowCount === 1;
};

export const lineOf = (
  t: ReturnType<typeof createTranslator>["t"],
  { kind, actor, title }: Pick<Notice, "kind" | "actor" | "title">,
) => t(`hub.notice.${kind}`, { name: actor ?? t("hub.nobody"), title: title ?? "" });

interface Reader {
  id: Id;
  email: string;
  locale: string;
  key: string;
}
const READER = `p.id, u.email, p.locale, p.mail_key as key`;
/** So that a quick answer to an answer becomes one mail and not two. */
const WAIT = "2 minutes";

/**
 * Sends what waits, one mail for each person. What does not fit into the day waits for the next.
 * Returns how many went out.
 */
export const sendMails = async (
  db: Pick<Database, "query">,
  post: Post,
  { url, perDay }: { url: string; perDay: number },
  wait = WAIT,
): Promise<number> => {
  let sent = 0;
  /** Counts first. A mail that then fails costs one of the day, and is tried again. */
  const allowed = async () => {
    const { rowCount } = await db.query(
      `insert into mails (day, sent) values (current_date, 1)
       on conflict (day) do update set sent = mails.sent + 1 where mails.sent < $1`,
      [perDay],
    );
    return rowCount === 1;
  };
  const send = async (to: Reader, subject: string, parts: string[]) => {
    const { t } = createTranslator(to.locale);
    const stop = `${url}/mail/stop?key=${to.key}`;
    await post({
      to: to.email,
      subject,
      text: [...parts, t("hub.mail.stop", { link: `${url}/account`, stop })].join("\n\n"),
      stop,
    });
    sent += 1;
  };

  const waiting = await db.query<Reader>(
    `select ${READER} from profiles p join "user" u on u.id = p.user_id
     where exists (select 1 from notices n where n.profile_id = p.id and n.mailed_at is null
       and n.read_at is null and n.created_at < now() - $1::interval
       and case when n.kind = 'news' then p.mail_news else p.mail_direct end)
     order by p.id limit 100`,
    [wait],
  );
  for (const to of waiting.rows) {
    const { rows } = await db.query<Row>(
      `select ${FIELDS} from ${TABLES} join profiles p on p.id = n.profile_id
       where n.profile_id = $1 and n.mailed_at is null and n.read_at is null
         and case when n.kind = 'news' then p.mail_news else p.mail_direct end
       order by n.created_at limit 50`,
      [to.id],
    );
    if (rows.length === 0) continue;
    if (!(await allowed())) return sent;
    const { t } = createTranslator(to.locale);
    const lines = rows.map((n) =>
      [lineOf(t, n), n.body, n.path && `${url}${n.path}`].filter(Boolean).join("\n"),
    );
    try {
      await send(
        to,
        rows.length === 1
          ? lineOf(t, rows[0]!)
          : t("hub.mail.several", { count: rows.length, name: APP_NAME }),
        lines,
      );
      await db.query("update notices set mailed_at = now() where id = any($1)", [
        rows.map((n) => n.id),
      ]);
    } catch (error) {
      console.error("a mail could not be sent:", error instanceof Error ? error.message : error);
      return sent;
    }
  }

  // Once a week, for those who asked for it: a way back to what they are learning.
  const weekly = await db.query<Reader>(
    `select ${READER} from profiles p join "user" u on u.id = p.user_id
     where p.mail_weekly and coalesce(p.weekly_at, '-infinity') < now() - interval '7 days'
       and exists (select 1 from companions c join roadmaps r on r.id = c.roadmap_id
         where c.profile_id = p.id and c.created_at < now() - interval '1 day'
           and r.withdrawn_at is null and r.removed_at is null)
     order by p.id limit 100`,
  );
  for (const to of weekly.rows) {
    const { rows } = await db.query<{
      id: Id;
      title: string;
      people: number;
      questions: number;
    }>(
      `select r.id, r.title,
         (select count(*)::int from companions x where x.roadmap_id = r.id) as people,
         (select count(*)::int from comments q where q.roadmap_id = r.id and q.thread_id is null
           and q.gone is null and q.created_at > now() - interval '7 days') as questions
       from companions c join roadmaps r on r.id = c.roadmap_id
       where c.profile_id = $1 and r.withdrawn_at is null and r.removed_at is null
       order by c.created_at desc limit 10`,
      [to.id],
    );
    if (!(await allowed())) return sent;
    const { t } = createTranslator(to.locale);
    try {
      await send(to, t("hub.mail.weekly"), [
        t("hub.mail.weeklyText"),
        ...rows.map(
          ({ id, title, people, questions }) =>
            `${title}\n${t("hub.mail.weeklyRoad", { people, questions })}\n${url}/road/${id}`,
        ),
      ]);
      await db.query("update profiles set weekly_at = now() where id = $1", [to.id]);
    } catch (error) {
      console.error("a mail could not be sent:", error instanceof Error ? error.message : error);
      return sent;
    }
  }
  return sent;
};

/** One server at a time, also while a new version of the hub starts beside the old one. */
const LOCK = 7_203_116;
export const mailRounds = (db: Database, post: Post, how: { url: string; perDay: number }) =>
  every(60_000, async () => {
    const client = await db.connect();
    try {
      const { rows } = await client.query<{ mine: boolean }>(
        "select pg_try_advisory_lock($1) as mine",
        [LOCK],
      );
      if (!rows[0]!.mine) return;
      try {
        await sendMails(client, post, how);
      } finally {
        await client.query("select pg_advisory_unlock($1)", [LOCK]);
      }
    } finally {
      client.release();
    }
  });
