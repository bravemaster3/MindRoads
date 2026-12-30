import type { PageFetcher } from "@mindroads/host";
import { parseHTML } from "linkedom";
import list from "./manuals.json" with { type: "json" };
import { rank, wordsOf } from "./passages.ts";
import type { Connector, FoundPage } from "./search.ts";

/**
 * Official documentation and open textbooks. Each one is found through its own table of contents,
 * so no search service and no key is needed. Books that forbid use with AI are not in the list.
 */
export interface Manual {
  name: string;
  /** Words or word groups in the field or the topic. */
  about: string[];
  kind: "official" | "textbook" | "other";
  /** Empty when the site does not state it clearly. */
  licence: string;
  /** Pages whose links are the chapters. */
  contents: string[];
  /** Named by hand, for a site whose table of contents cannot be read. */
  pages?: Chapter[];
}
export const MANUALS = list as Manual[];

const said = (text: string) => ` ${wordsOf(text).join(" ")} `;
export const manualsFor = (about: string, manuals: readonly Manual[] = MANUALS) => {
  const words = said(about);
  return manuals.filter((m) => m.about.some((a) => words.includes(said(a))));
};

interface Chapter {
  url: string;
  title: string;
}
export const chaptersOf = (html: string, address: string): Chapter[] => {
  const { document } = parseHTML(html);
  const base = new URL(address);
  const folder = base.pathname.replace(/[^/]*$/, "");
  const chapters = new Map<string, string>();
  for (const link of document.querySelectorAll("a[href]")) {
    const title = (link.textContent ?? "").replace(/\s+/g, " ").trim();
    const href = link.getAttribute("href") ?? "";
    if (!title || !URL.canParse(href, base.href)) continue;
    const url = new URL(href, base);
    url.hash = "";
    if (url.origin !== base.origin || !url.pathname.startsWith(folder) || url.href === base.href)
      continue;
    // Several links lead to parts of one page. Their names together say what is on it.
    const known = chapters.get(url.href) ?? "";
    if (known.length < 400) chapters.set(url.href, known ? `${known}. ${title}` : title);
  }
  return [...chapters].map(([url, title]) => ({ url, title }));
};

/** A table of contents changes rarely, and every step asks for it. */
const kept = new Map<string, Promise<Chapter[]>>();

export const manuals = (fetcher: PageFetcher, all: readonly Manual[] = MANUALS): Connector => ({
  id: "manuals",
  async search(query, _language, limit, { about = "" } = {}) {
    const found = await Promise.all(
      manualsFor(about, all).map(async (manual) => {
        const parts = await Promise.all(
          manual.contents.map((address) => {
            const chapters =
              kept.get(address) ??
              fetcher.fetchPage(address).then((page) => chaptersOf(page.body, page.url));
            kept.set(address, chapters);
            // A lost connection is not kept.
            return chapters.catch(() => {
              kept.delete(address);
              return [];
            });
          }),
        );
        return [...(manual.pages ?? []), ...parts.flat()].map((chapter) => ({
          ...chapter,
          manual,
        }));
      }),
    );
    const chapters = new Map(found.flat().map((c) => [c.url, c]));
    // The name of the field is on every page and says nothing about the chapter.
    const field = new Set(wordsOf(about));
    const own = wordsOf(query).filter((w) => !field.has(w));
    const wanted = own.length ? own.join(" ") : query;
    const titles = [...chapters.values()].map((c) => ({
      sourceId: c.url,
      title: "",
      text: c.title,
    }));
    const best = rank(wanted, titles, limit, 1);
    // No chapter has this name. The one about the whole topic may still speak of it.
    return (best.length ? best : rank(about, titles, 1, 1)).map(({ sourceId }): FoundPage => {
      const { manual, title, url } = chapters.get(sourceId)!;
      return {
        title:
          `${manual.name}: ${title.split(". ").find((t) => /\p{L}{3}/u.test(t)) ?? title}`.slice(
            0,
            200,
          ),
        url,
        publisher: manual.name,
        licence: manual.licence,
        kind: manual.kind,
      };
    });
  },
});
