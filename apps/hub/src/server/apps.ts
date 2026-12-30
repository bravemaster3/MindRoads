import { createHash, randomBytes, randomInt } from "node:crypto";
import { newId } from "@mindroads/format";
import type { Database } from "./db.ts";

/**
 * Connects the app on somebody's computer to their account. The app shows a short code and opens
 * the browser. There the person signs in, compares the code and says yes, and only then the app
 * gets a key. It never sees how they sign in. The key can keep private copies and nothing public:
 * for sharing with everybody the person still decides in the browser.
 */
export const LINK_MINUTES = 10;
const MOST_WAITING = 500;
/** Without letters and digits that look alike. */
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const hash = (secret: string) => createHash("sha256").update(secret).digest("hex");
const newSecret = () => randomBytes(32).toString("base64url");
const clean = (name: string) =>
  name
    .replace(/[^\p{L}\p{N} ._-]/gu, "")
    .trim()
    .slice(0, 60) || "?";

export const startLink = async (db: Database, name: string) => {
  await db.query(
    `delete from app_links where created_at < now() - interval '${LINK_MINUTES} minutes'`,
  );
  const letters = Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join("");
  const code = `${letters.slice(0, 4)}-${letters.slice(4)}`;
  const secret = newSecret();
  const { rowCount } = await db.query(
    `insert into app_links (code, secret, name)
     select $1, $2, $3 where (select count(*) from app_links) < $4 on conflict do nothing`,
    [code, hash(secret), clean(name), MOST_WAITING],
  );
  return rowCount === 1 ? { code, secret } : null;
};

const WAITING = `profile_id is null and created_at > now() - interval '${LINK_MINUTES} minutes'`;
/** The name of the computer that waits with this code. */
export const waiting = async (db: Database, code: string): Promise<string | null> => {
  const { rows } = await db.query<{ name: string }>(
    `select name from app_links where code = $1 and ${WAITING}`,
    [code],
  );
  return rows[0]?.name ?? null;
};
export const allow = async (db: Database, code: string, profile: string): Promise<boolean> => {
  const { rowCount } = await db.query(
    `update app_links set profile_id = $2 where code = $1 and ${WAITING}`,
    [code, profile],
  );
  return rowCount === 1;
};

/** The key, once. "waiting" while nobody said yes, and null when it is too late. */
export const finishLink = async (
  db: Database,
  secret: string,
): Promise<{ key: string } | "waiting" | null> => {
  const { rows } = await db.query<{ profile: string | null; name: string }>(
    `select profile_id as profile, name from app_links
     where secret = $1 and created_at > now() - interval '${LINK_MINUTES} minutes'`,
    [hash(secret)],
  );
  if (!rows[0]) return null;
  if (!rows[0].profile) return "waiting";
  const key = newSecret();
  // In one statement, so that two questions at the same time cannot both get a key.
  const { rowCount } = await db.query(
    `with used as (delete from app_links where secret = $1 returning profile_id, name)
     insert into app_keys (id, profile_id, name, secret) select $2, profile_id, name, $3 from used`,
    [hash(secret), newId(), hash(key)],
  );
  return rowCount === 1 ? { key } : null;
};

export interface AppPerson {
  id: string;
  profile: string;
  name: string | null;
  email: string;
}
/** Whose app is asking, from the header that it sends. */
export const personOfApp = async (
  db: Database,
  header: string | undefined,
): Promise<AppPerson | null> => {
  const key = /^Bearer ([\w-]{20,100})$/.exec(header ?? "")?.[1];
  if (!key) return null;
  const { rows } = await db.query<AppPerson>(
    `update app_keys k set used_at = now() from profiles p, "user" u
     where k.secret = $1 and p.id = k.profile_id and u.id = p.user_id
     returning k.id, p.id as profile, p.name, u.email`,
    [hash(key)],
  );
  return rows[0] ?? null;
};

export interface App {
  id: string;
  name: string;
  used: string;
}
export const appsOf = async (db: Database, profile: string): Promise<App[]> => {
  const { rows } = await db.query<{ id: string; name: string; used: Date }>(
    "select id, name, used_at as used from app_keys where profile_id = $1 order by used_at desc",
    [profile],
  );
  return rows.map((r) => ({ ...r, used: r.used.toISOString() }));
};
export const dropApp = async (db: Database, profile: string, id: string) => {
  await db.query("delete from app_keys where id = $1 and profile_id = $2", [id, profile]);
};
