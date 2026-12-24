import { parseHTML } from "linkedom";
import { rank } from "./passages.ts";
import type { Found } from "./search.ts";

/** Copies, catalogues and places that only show a summary or a login. */
const USELESS =
  /archive\.org|archive\.(is|today|ph)|doi\.org|books\.google|patents\.google|jstor|worldcat|semanticscholar|researchgate|academia\.edu|britannica\.com|ncbi\.nlm\.nih\.gov|sciencedirect|tandfonline|wiley\.com|springer|oup\.com|youtube\.|\.(pdf|docx?|pptx?)$/i;
const OFFICIAL = /\.(gov|int|mil)(\.[a-z]{2})?$|\.gouv\.fr$|\.europa\.eu$|\.admin\.ch$/;

/** Public bodies and universities, for subjects where a mistake can hurt. */
export const isTrusted = (address: string) => {
  const { hostname } = new URL(address);
  return (
    OFFICIAL.test(hostname) ||
    /\.edu(\.[a-z]{2})?$|\.ac\.[a-z]{2}$|(^|\.)libretexts\.org$/.test(hostname)
  );
};

/**
 * The works behind an encyclopedia article. They were chosen by its authors, and they carry the
 * roadmap beyond the encyclopedia itself.
 */
export const citedIn = (html: string, query: string, limit: number): Found[] => {
  const { document } = parseHTML(html);
  const works = new Map<string, string>();
  // Not every language marks its references as cite.
  for (const link of document.querySelectorAll("cite a.external, .references a.external")) {
    const href = link.getAttribute("href") ?? "";
    const title = (link.textContent ?? "").replace(/^["“\s]+|["”\s]+$/g, "");
    if (!title || !URL.canParse(href)) continue;
    const url = new URL(href);
    url.hash = "";
    // Roadmaps only link to safe addresses. A site without one is left out when it does not answer.
    if (url.protocol === "http:") url.protocol = "https:";
    if (url.protocol !== "https:" || USELESS.test(url.hostname + url.pathname)) continue;
    // The first link of a reference is the work, the others are copies of it.
    if (!works.has(url.href)) works.set(url.href, title);
  }
  return rank(
    query,
    [...works].map(([sourceId, text]) => ({ sourceId, title: "", text })),
    limit,
    1,
  ).map(({ sourceId, text }) => {
    const { hostname } = new URL(sourceId);
    return {
      title: text.slice(0, 200),
      url: sourceId,
      publisher: hostname.replace(/^www\./, ""),
      licence: "",
      kind: OFFICIAL.test(hostname) ? "official" : "other",
    };
  });
};
