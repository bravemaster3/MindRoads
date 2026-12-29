import { writeRoadmapFile } from "@mindroads/format";
import { data, type LoaderFunctionArgs } from "react-router";
import { hub } from "../../server/context.ts";
import { read } from "../../server/sharing.ts";
import { versionIn } from "./road.tsx";

/** The roadmap as a file that the app opens. */
export const loader = async ({ request, params, context }: LoaderFunctionArgs) => {
  const found = await read(context.get(hub), params["id"]!, versionIn(request));
  if (!found) throw data(null, { status: 404 }) as unknown as Error;
  const name = found.content.roadmap.title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
  return new Response(await writeRoadmapFile(found.content), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="roadmap.mindroad"; filename*=UTF-8''${encodeURIComponent(name || "roadmap")}.mindroad`,
    },
  });
};
