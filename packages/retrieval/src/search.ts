import type { PageFetcher } from "@mindroads/host";

/** A page worth reading, before anybody has read it. */
export interface Found {
  title: string;
  url: string;
  publisher: string;
  licence: string;
  kind: "encyclopedia" | "textbook";
}
export interface Connector {
  id: string;
  search(query: string, language: string, limit: number): Promise<Found[]>;
}

const text = (value: unknown) => (typeof value === "string" ? value : "");

/** Wikipedia, Wikibooks and Wikiversity answer the same questions at the same kind of address. */
const wiki = (
  fetcher: PageFetcher,
  site: "wikipedia" | "wikibooks" | "wikiversity",
  publisher: string,
  kind: Found["kind"],
): Connector => ({
  id: site,
  async search(query, language, limit) {
    // Only letters: this becomes the name of a server.
    const code = new Intl.Locale(language).language;
    if (!/^[a-z]{2,3}$/.test(code)) return [];
    const address = new URL(`https://${code}.${site}.org/w/api.php`);
    address.search = new URLSearchParams({
      action: "query",
      list: "search",
      srsearch: query.slice(0, 200),
      srlimit: String(limit),
      srnamespace: "0",
      format: "json",
    }).toString();
    const answer = JSON.parse((await fetcher.fetchPage(address.href)).body) as {
      query?: { search?: { title?: unknown }[] };
    };
    return (answer.query?.search ?? [])
      .map((r) => text(r.title))
      .filter((title) => title && !/\(disambiguation\)$/.test(title))
      .map((title) => ({
        title,
        url: `https://${code}.${site}.org/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`,
        publisher,
        licence: "CC BY-SA 4.0",
        kind,
      }));
  },
});

/** The open sources that need no key (SPEC 7.3). The others follow. */
export const openConnectors = (fetcher: PageFetcher): Connector[] => [
  wiki(fetcher, "wikipedia", "Wikipedia", "encyclopedia"),
  wiki(fetcher, "wikibooks", "Wikibooks", "textbook"),
];
