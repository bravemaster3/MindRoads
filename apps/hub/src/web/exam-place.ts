import { data, type LoaderFunctionArgs } from "react-router";
import { hub } from "../server/context.ts";
import type { ExamPlace } from "../server/exams.ts";
import { personOf } from "./server.ts";

/**
 * Whose exams a page may show: of a kept roadmap to whoever may read it, and of a public one only
 * the copy for everybody. The same rules as for the lessons, without reading them all.
 */
export const examPlace = async (
  asked: Pick<LoaderFunctionArgs, "request" | "context" | "params">,
) => {
  const { db } = asked.context.get(hub);
  const { key, id } = asked.params;
  const viewer = key ? ((await personOf(asked))?.profile.id ?? null) : null;
  const { rows } = await db.query<{ owner: string; id: string; title: string; language: string }>(
    key
      ? `select profile_id as owner, roadmap_id as id, title, language from kept
         where key = $1 and (open or profile_id = $2)`
      : `select keeper_id as owner, id, title, language from roadmaps
         where id = $1 and withdrawn_at is null and removed_at is null`,
    key ? [key, viewer] : [id],
  );
  const road = rows[0];
  if (!road) throw data(null, { status: 404 }) as unknown as Error;
  const place: ExamPlace = { owner: road.owner, roadmap: road.id, shared: !key };
  return {
    db,
    place,
    base: key ? `/kept/${key}` : `/road/${road.id}`,
    road: { id: road.id, title: road.title, language: road.language },
  };
};
