import type { PageFetcher } from "@mindroads/host";
import { describe, expect, it } from "vitest";
import { citedIn } from "./cited.ts";
import { MANUALS, chaptersOf, manuals, manualsFor } from "./manuals.ts";
import { mayRead, polite, refusesAi } from "./manners.ts";
import { openConnectors } from "./search.ts";
import { mixed } from "./passages.ts";

const site = (pages: Record<string, string>, asked: string[] = []): PageFetcher => ({
  fetchPage: (url) => {
    asked.push(url);
    const body = pages[url];
    if (body === undefined) return Promise.reject(new Error("the page answered with status 404"));
    const contentType = url.endsWith(".txt") ? "text/plain" : "text/html";
    return Promise.resolve({ url, contentType, body, fetchedAt: "2026-01-01T00:00:00.000Z" });
  },
});

describe("manuals", () => {
  it("knows which manual fits a subject", () => {
    const names = (about: string) => manualsFor(about).map((m) => m.name);
    expect(names("Rust Ownership and borrowing")).toContain("The Rust Programming Language");
    expect(names("Music Theory")).toEqual(["Open Music Theory"]);
    expect(names("trust in teams")).toEqual([]);
    for (const m of MANUALS) for (const c of m.contents) expect(new URL(c).protocol).toBe("https:");
  });
  it("finds the chapter through the table of contents, and asks for it once", async () => {
    const contents = `<a href="ch1.html">1. Hello Rust</a><a href="ch4.html#a">4. Ownership</a>
      <a href="ch4.html#b">Moves</a><a href="https://else.example/x">Ownership shop</a><a href="../up">Up</a>`;
    expect(chaptersOf(contents, "https://a.example/book/toc.html")).toEqual([
      { url: "https://a.example/book/ch1.html", title: "1. Hello Rust" },
      { url: "https://a.example/book/ch4.html", title: "4. Ownership. Moves" },
    ]);
    const asked: string[] = [];
    const book = {
      name: "Book",
      about: ["rust"],
      kind: "official" as const,
      licence: "MIT",
      contents: ["https://a.example/book/toc.html"],
    };
    const source = manuals(site({ "https://a.example/book/toc.html": contents }, asked), [book]);
    const found = await source.search("Ownership Rust", "en", 1, { about: "Rust" });
    expect(found.map((f) => [f.url, f.publisher])).toEqual([
      ["https://a.example/book/ch4.html", "Book"],
    ]);
    await source.search("Moves", "en", 1, { about: "Rust" });
    expect(asked).toHaveLength(1);
  });
});

it("finds pages that are named by hand, for topics in other languages too", async () => {
  const found = await manuals(site({})).search("Tire pressure cycling", "fr", 1, {
    about: "cycling Réparer son vélo",
  });
  expect(found[0]!.url).toBe("https://www.sheldonbrown.com/tires.html");
});

describe("cited works", () => {
  it("takes the fitting ones, on safe addresses, without copies and catalogues", () => {
    const cite = (url: string, title: string) =>
      `<cite><a class="external text" href="${url}">"${title}"</a></cite>`;
    const html = [
      cite("http://www.bike.example/tyres", "Bicycle tyre pressure"),
      cite("https://web.archive.org/web/1/x", "Bicycle tyre copy"),
      cite("https://food.example/bread", "Bread"),
      cite("https://www.health.gov/tyre", "Tyre injuries"),
      cite("javascript:alert(1)", "Tyre"),
    ].join("");
    const found = citedIn(html, "tyre pressure", 5);
    expect(found.map((f) => [f.url, f.publisher, f.kind])).toEqual([
      ["https://www.bike.example/tyres", "bike.example", "other"],
      ["https://www.health.gov/tyre", "health.gov", "official"],
    ]);
  });
});

it("searches in the learner's language when the English one finds nothing", async () => {
  const asked: string[] = [];
  const wikipedia = openConnectors({
    fetchPage: (url) => {
      asked.push(url);
      const pages = url.startsWith("https://fr.") ? [{ title: "Chambre à air", index: 1 }] : [];
      const body = JSON.stringify({ query: { pages } });
      return Promise.resolve({ url, contentType: "", fetchedAt: "", body });
    },
  }).find((c) => c.id === "wikipedia")!;
  const found = await wikipedia.search("Chambre à air cycling", "fr", 1, {
    plain: "Chambre à air",
  });
  expect(found.map((f) => f.url)).toEqual(["https://fr.wikipedia.org/wiki/Chambre_%C3%A0_air"]);
  expect(asked[1]).not.toContain("cycling");
});

describe("manners", () => {
  it("follows the rules of a site", () => {
    const rules =
      "User-agent: Other\nDisallow: /\n\nUser-agent: *\nDisallow: /w/\nAllow: /w/ok\nDisallow: /*.pdf$";
    expect(mayRead(rules, "/wiki/A")).toBe(true);
    expect(mayRead(rules, "/w/index")).toBe(false);
    expect(mayRead(rules, "/w/ok/1")).toBe(true);
    expect(mayRead(rules, "/a/b.pdf")).toBe(false);
    expect(mayRead(rules, "/a/b.pdf?x")).toBe(true);
    expect(mayRead("User-agent: MindroadsApp\nDisallow: /\nUser-agent: *\nAllow: /", "/a")).toBe(
      false,
    );
    expect(mayRead("", "/a")).toBe(true);
  });
  it("respects authors who refuse use with AI, and still reads about AI", () => {
    expect(
      refusesAi(
        "<p>This book may not be used in the training of <b>large language models</b>.</p>",
      ),
    ).toBe(true);
    expect(refusesAi('<meta name="robots" content="noai, noimageai">')).toBe(true);
    expect(refusesAi("<p>Answers may not be correct when large language models guess.</p>")).toBe(
      false,
    );
  });
  it("asks each site once and does not open what is closed", async () => {
    const asked: string[] = [];
    const reader = polite(
      site(
        {
          "https://a.example/robots.txt": "User-agent: *\nDisallow: /private",
          "https://a.example/x": "x",
          "https://a.example/private/y": "y",
        },
        asked,
      ),
    );
    await reader.fetchPage("https://a.example/x");
    await expect(reader.fetchPage("https://a.example/private/y")).rejects.toThrow("allow");
    expect(asked).toEqual(["https://a.example/robots.txt", "https://a.example/x"]);
  });
});

it("mixes publishers, and fills up from one when there is nothing else", () => {
  const text = Array.from({ length: 9 }, () => "Voltage divider and resistors. ".repeat(28)).join(
    "\n",
  );
  const page = (sourceId: string, publisher: string) => ({ sourceId, title: "", text, publisher });
  const many = mixed(
    "voltage",
    [page("a", "W"), page("b", "W"), page("c", "W"), page("d", "M")],
    4,
  );
  expect(many.map((c) => c.publisher).sort()).toEqual(["M", "M", "W", "W"]);
  expect(mixed("voltage", [page("a", "W"), page("b", "W")], 4)).toHaveLength(4);
});
