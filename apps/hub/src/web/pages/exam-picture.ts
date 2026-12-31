import { data, type LoaderFunctionArgs } from "react-router";
import { pictureAt } from "../../server/exams.ts";
import { examPlace } from "../exam-place.ts";

export const loader = async (asked: LoaderFunctionArgs) => {
  const { db, place } = await examPlace(asked);
  const bytes = await pictureAt(db, place, asked.params["name"]!);
  if (!bytes) throw data(null, { status: 404 }) as unknown as Error;
  return new Response(bytes, {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400" },
  });
};
