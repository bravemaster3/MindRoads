import type { PageFetcher } from "@mindroads/host";

/** A page worth reading, before anybody has read it. */
export interface Found {
  title: string;
  url: string;
  publisher: string;
  licence: string;
  kind: "encyclopedia" | "textbook";
}
export interface FoundPage extends Found {
  /** The same article in the learner's language, linked by the authors of the encyclopedia. */
  translation?: Found;
}
export interface Connector {
  id: string;
  /** Searches in English, where most is written. The query is in English too. */
  search(query: string, language: string, limit: number): Promise<FoundPage[]>;
}

interface Answer {
  query?: { pages?: { title?: unknown; index?: number; langlinks?: { title?: unknown }[] }[] };
}

/** Wikipedia, Wikibooks and Wikiversity answer the same questions at the same kind of address. */
const wiki = (
  fetcher: PageFetcher,
  site: "wikipedia" | "wikibooks" | "wikiversity",
  publisher: string,
  kind: Found["kind"],
): Connector => {
  const article = (code: string, title: string): Found => ({
    title,
    url: `https://${code}.${site}.org/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`,
    publisher,
    licence: "CC BY-SA 4.0",
    kind,
  });
  return {
    id: site,
    async search(query, language, limit) {
      // Only letters: this becomes the name of a server.
      const code = new Intl.Locale(language).language;
      if (!/^[a-z]{2,3}$/.test(code)) return [];
      const address = new URL(`https://en.${site}.org/w/api.php`);
      address.search = new URLSearchParams({
        action: "query",
        generator: "search",
        gsrsearch: query.slice(0, 200),
        gsrlimit: String(limit),
        gsrnamespace: "0",
        ...(code === "en" ? {} : { prop: "langlinks", lllang: code, lllimit: "max" }),
        format: "json",
        formatversion: "2",
      }).toString();
      const answer = JSON.parse((await fetcher.fetchPage(address.href)).body) as Answer;
      return (answer.query?.pages ?? [])
        .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
        .flatMap(({ title, langlinks }) => {
          if (typeof title !== "string" || title.endsWith("(disambiguation)")) return [];
          const own = langlinks?.[0]?.title;
          return [
            {
              ...article("en", title),
              ...(typeof own === "string" ? { translation: article(code, own) } : {}),
            },
          ];
        });
    },
  };
};

/** The open sources that need no key (SPEC 7.3). The others follow. */
export const openConnectors = (fetcher: PageFetcher): Connector[] => [
  wiki(fetcher, "wikipedia", "Wikipedia", "encyclopedia"),
  wiki(fetcher, "wikibooks", "Wikibooks", "textbook"),
];
