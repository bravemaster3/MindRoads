import { data, type LoaderFunctionArgs } from "react-router";
import { hub } from "../../server/context.ts";
import { readKept } from "../../server/kept.ts";
import { personOf } from "../server.ts";

/** The file, to open it in the app. */
export const loader = async (asked: LoaderFunctionArgs) => {
  const person = await personOf(asked);
  const found = await readKept(
    asked.context.get(hub).db,
    asked.params["key"]!,
    person?.profile.id ?? null,
  );
  if (!found) throw data(null, { status: 404 }) as unknown as Error;
  return new Response(new Uint8Array(found.file), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${found.content.roadmap.id}.mindroad"`,
      "Cache-Control": "private, no-store",
    },
  });
};
