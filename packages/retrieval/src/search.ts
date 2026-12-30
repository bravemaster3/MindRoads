import type { PageFetcher } from "@mindroads/host";
import { manuals } from "./manuals.ts";
import { polite } from "./manners.ts";
import { papers } from "./papers.ts";

/** A page worth reading, before anybody has read it. */
export interface Found {
  title: string;
  url: string;
  publisher: string;
  licence: string;
  kind: "encyclopedia" | "textbook" | "official" | "paper" | "other";
  year?: number;
  /** What the service sent with its answer. Then no page has to be read. */
  text?: string;
}
export interface FoundPage extends Found {
  /** The same article in the learner's language, linked by the authors of the encyclopedia. */
  translation?: Found;
}
/** What a source may need besides the words to look for. */
export interface More {
  /** The field and the topic, for sources that only know some subjects. */
  about?: string;
  /** The query as the model wrote it, without the field that was added to make it clear. */
  plain?: string;
}
export interface Connector {
  id: string;
  /** Searches in English, where most is written. The query should be in English too. */
  search(query: string, language: string, limit: number, more?: More): Promise<FoundPage[]>;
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
    async search(query, language, limit, { plain = query } = {}) {
      // Only letters: this becomes the name of a server.
      const code = new Intl.Locale(language).language;
      if (!/^[a-z]{2,3}$/.test(code)) return [];
      const ask = async (server: string, words: string): Promise<FoundPage[]> => {
        const address = new URL(`https://${server}.${site}.org/w/api.php`);
        address.search = new URLSearchParams({
          action: "query",
          generator: "search",
          gsrsearch: words.slice(0, 200),
          gsrlimit: String(limit),
          gsrnamespace: "0",
          ...(code === server ? {} : { prop: "langlinks", lllang: code, lllimit: "max" }),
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
                ...article(server, title),
                ...(typeof own === "string" ? { translation: article(code, own) } : {}),
              },
            ];
          });
      };
      const found = await ask("en", query);
      // Small models sometimes search in the language of the learner after all.
      return found.length || code === "en" ? found : ask(code, plain);
    },
  };
};

/** The open sources that need no key (SPEC 7.3). Those closest to the makers of a thing come first. */
export const openConnectors = (fetcher: PageFetcher): Connector[] => [
  manuals(polite(fetcher)),
  wiki(fetcher, "wikiversity", "Wikiversity", "textbook"),
  wiki(fetcher, "wikipedia", "Wikipedia", "encyclopedia"),
  wiki(fetcher, "wikibooks", "Wikibooks", "textbook"),
  papers(fetcher),
];
