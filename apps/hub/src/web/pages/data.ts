import type { LoaderFunctionArgs } from "react-router";
import { hub } from "../../server/context.ts";
import { signedIn } from "../server.ts";

/** Everything the hub knows about the person who asks. */
export const loader = async (asked: LoaderFunctionArgs) => {
  const { user, profile } = await signedIn(asked);
  const { db } = asked.context.get(hub);
  const all = async (sql: string, id: string) => (await db.query<object>(sql, [id])).rows;
  const [
    account,
    connected,
    sessions,
    versions,
    settings,
    comments,
    suggestions,
    learning,
    kept,
    apps,
    exams,
    wishes,
  ] = await Promise.all([
    all(`select email, name, image, "createdAt" from "user" where id = $1`, user),
    all(`select "providerId", "accountId", "createdAt" from account where "userId" = $1`, user),
    all(`select "createdAt", "ipAddress", "userAgent" from session where "userId" = $1`, user),
    all(
      `select roadmap_id as roadmap, number, message, created_at as "createdAt"
       from versions where author_id = $1 order by created_at`,
      profile.id,
    ),
    all(
      `select locale, mail_direct as "mailDirect", mail_weekly as "mailWeekly",
         mail_news as "mailNews" from profiles where id = $1`,
      profile.id,
    ),
    all(
      `select roadmap_id as roadmap, step_id as step, body, created_at as "createdAt"
       from comments where author_id = $1 order by created_at`,
      profile.id,
    ),
    all(
      `select roadmap_id as roadmap, message, state, created_at as "createdAt"
       from suggestions where author_id = $1 order by created_at`,
      profile.id,
    ),
    all(
      `select roadmap_id as roadmap, created_at as "since" from companions where profile_id = $1`,
      profile.id,
    ),
    all(
      `select roadmap_id as roadmap, title, open, updated_at as "updatedAt"
       from kept where profile_id = $1 order by updated_at`,
      profile.id,
    ),
    all(
      `select name, created_at as "createdAt", used_at as "usedAt"
       from app_keys where profile_id = $1 order by created_at`,
      profile.id,
    ),
    all(
      `select roadmap_id as roadmap, shared, papers, updated_at as "updatedAt"
       from exam_sets where owner_id = $1 order by updated_at`,
      profile.id,
    ),
    all(
      `select roadmap_id as roadmap, step_id as step, body, state, created_at as "createdAt"
       from wishes where author_id = $1 order by created_at`,
      profile.id,
    ),
  ]);
  return Response.json(
    {
      account: account[0],
      profile,
      connected,
      sessions,
      versions,
      settings,
      comments,
      suggestions,
      learning,
      kept,
      apps,
      exams,
      wishes,
    },
    {
      headers: {
        "Content-Disposition": 'attachment; filename="mindroads-account.json"',
        "Cache-Control": "no-store",
      },
    },
  );
};
