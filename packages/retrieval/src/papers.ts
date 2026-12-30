import type { PageFetcher } from "@mindroads/host";
import { wordsOf } from "./passages.ts";
import type { Connector, FoundPage } from "./search.ts";

interface Paper {
  id?: unknown;
  source?: unknown;
  title?: unknown;
  pubYear?: unknown;
  abstractText?: unknown;
}
const text = (value: unknown) =>
  typeof value === "string"
    ? value
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
    : "";

/**
 * Review articles in the life sciences, from Europe PMC. Its service for programs sends the
 * abstract with the answer, so no page is read. Only open licences, and only reviews: one study
 * alone is no ground for a lesson.
 */
export const papers = (fetcher: PageFetcher): Connector => ({
  id: "papers",
  async search(query, _language, limit) {
    // Only words, so that nothing in it is read as a command of the search language.
    const words = [...new Set(wordsOf(query))].filter((w) => w.length > 2);
    // One word alone finds papers about something else.
    if (words.length < 2) return [];
    const address = new URL("https://www.ebi.ac.uk/europepmc/webservices/rest/search");
    address.search = new URLSearchParams({
      query: `TITLE:(${words.map((w) => `"${w}"`).join(" AND ")}) AND PUB_TYPE:review AND LICENSE:"cc by" AND HAS_ABSTRACT:y AND LANG:eng`,
      sort: "CITED desc",
      format: "json",
      pageSize: String(limit),
      resultType: "core",
    }).toString();
    const answer = JSON.parse((await fetcher.fetchPage(address.href)).body) as {
      resultList?: { result?: Paper[] };
    };
    return (answer.resultList?.result ?? []).flatMap((p): FoundPage[] => {
      const title = text(p.title).replace(/\s*\.$/, "");
      const own = text(p.abstractText);
      if (!title || !own || !/^[A-Z]{3}$/.test(String(p.source)) || !/^\w+$/.test(String(p.id)))
        return [];
      const year = Number(p.pubYear);
      return [
        {
          title,
          url: `https://europepmc.org/article/${String(p.source)}/${String(p.id)}`,
          publisher: "Europe PMC",
          licence: "CC BY",
          kind: "paper",
          text: own,
          ...(Number.isInteger(year) ? { year } : {}),
        },
      ];
    });
  },
});
