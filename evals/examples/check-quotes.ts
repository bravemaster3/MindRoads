/** Hard rule 2: reads every source of the example roadmaps and looks for each quote. */
import { nodePageFetcher } from "@mindroads/host/node";
import { extractPage, indexPage, matchQuote } from "@mindroads/retrieval";
import { examples } from "../../apps/desktop/src/examples/index.ts";

const fetcher = nodePageFetcher();
let bad = 0;
let unread = 0;
for (const make of Object.values(examples)) {
  const { steps, sources } = await make();
  const pages = new Map<string, ReturnType<typeof indexPage>>();
  // One at a time, to be a polite guest.
  for (const { id, url } of Object.values(sources))
    try {
      pages.set(id, indexPage(extractPage((await fetcher.fetchPage(url)).body).text));
    } catch (error) {
      unread += 1;
      console.log(`UNREAD ${url}: ${String(error)}`);
    }
  for (const claim of Object.values(steps).flatMap((s) => s.claims))
    for (const e of claim.evidence) {
      const page = pages.get(e.sourceId);
      if (!page) continue;
      const found = matchQuote(e.quote, page);
      const ok = found?.matched === e.matched;
      if (!ok) bad += 1;
      console.log(`${ok ? "ok  " : "BAD "} ${sources[e.sourceId]!.title}: ${e.quote.slice(0, 70)}`);
    }
}
console.log(
  bad || unread
    ? `${bad} quotes were not found, ${unread} pages could not be read`
    : "Every quote was found",
);
process.exit(bad || unread ? 1 : 0);
