/**
 * Phase 0 experiment (b): quote matching on 20 real pages in 5 languages.
 * Pages are cached outside the repository, because page text must never be published.
 * The random choices use a fixed seed, so a rerun on the same pages gives the same numbers.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { nodePageFetcher } from "@mindroads/host/node";
import { extractPage, indexPage, matchQuote, type PageIndex } from "@mindroads/retrieval";
import list from "./pages.json" with { type: "json" };

const cache = process.env["MINDROADS_EVAL_CACHE"] ?? join(tmpdir(), "mindroads-eval-pages");
mkdirSync(cache, { recursive: true });
const QUOTES_PER_PAGE = 40;

let seed = 20261223;
const random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};
const pick = <T>(items: T[]): T => items[Math.floor(random() * items.length)]!;

const fetcher = nodePageFetcher();
const load = async (url: string): Promise<string> => {
  const file = join(cache, `${createHash("sha256").update(url).digest("hex").slice(0, 16)}.html`);
  if (!existsSync(file)) writeFileSync(file, (await fetcher.fetchPage(url)).body);
  return readFileSync(file, "utf8");
};

interface Page {
  lang: string;
  url: string;
  index: PageIndex;
  sentences: string[];
}
const failures: string[] = [];
const loadLanguage = async ([lang, urls]: [string, string[]]): Promise<Page[]> => {
  const pages: Page[] = [];
  for (const url of urls) {
    try {
      const { text } = extractPage(await load(url));
      const segmenter = new Intl.Segmenter(lang, { granularity: "sentence" });
      const sentences = text
        .split("\n")
        .flatMap((line) => Array.from(segmenter.segment(line), (s) => s.segment.trim()))
        .filter((s) => (lang === "ja" ? s.length >= 20 : s.split(" ").length >= 8));
      pages.push({ lang, url, index: indexPage(text), sentences });
    } catch (error) {
      failures.push(`${url}: ${String(error)}`);
    }
  }
  return pages;
};

/**
 * A quote as a model would return it: up to 20 words or 40 Japanese characters. A cut never lands
 * inside a Latin word or a number.
 */
const quoteFrom = (page: Page): string => {
  const sentence = pick(page.sentences);
  if (page.lang !== "ja") return sentence.split(" ").slice(0, 20).join(" ");
  const cut = sentence.slice(0, 40);
  return sentence.length > 40 ? cut.replace(/[\p{Script=Latin}\p{N}\p{M}.,]+$/u, "") : cut;
};

const NEGATIONS: Record<string, RegExp> = {
  en: / (not|no|never) /i,
  fr: / (pas|jamais|aucune?|non) /i,
  sv: / (inte|aldrig|ej|ingen|inga) /i,
  ar: / (لا|لم|لن|ليس|ليست|غير) /,
  ja: /(ない|なかった|ません)/,
};

type Case = (page: Page, all: Page[]) => string | null;
const shouldMatch: Record<string, Case> = {
  verbatim: (p) => quoteFrom(p),
  "spacing, case and quote marks changed": (p) =>
    quoteFrom(p)
      .toUpperCase()
      .toLowerCase()
      .replace(/ /g, "\n ")
      .replace(/["“”«»]/g, "''"),
  "decomposed Unicode": (p) => quoteFrom(p).normalize("NFD"),
  "final punctuation dropped": (p) => quoteFrom(p).replace(/[.,;:!?。、،؟]+$/u, ""),
};
const wordsOf = (p: Page) => (p.lang === "ja" ? null : quoteFrom(p).split(" "));
const shouldReject: Record<string, Case> = {
  "from another page in the same language": (p, all) =>
    quoteFrom(pick(all.filter((o) => o.lang === p.lang && o.url !== p.url))),
  "one digit changed": (p) => {
    for (let i = 0; i < 60; i += 1) {
      const q = quoteFrom(p).replace(/\[\d{1,3}\]/g, "");
      const digits = [...q.matchAll(/[0-9]/g)];
      if (digits.length === 0) continue;
      const at = pick(digits).index;
      return q.slice(0, at) + ((Number(q[at]) + 1) % 10) + q.slice(at + 1);
    }
    return null;
  },
  "negation dropped": (p) => {
    const pattern = NEGATIONS[p.lang]!;
    for (let i = 0; i < 200; i += 1) {
      const q = quoteFrom(p);
      // Losing the last words is a shorter quote, which is still genuine. Only cuts in the middle count.
      const found = pattern.exec(q);
      if (found && found.index + found[0].length < q.length - 6)
        return q.replace(pattern, p.lang === "ja" ? "" : " ");
    }
    return null;
  },
  "one word replaced by another from the page": (p) => {
    const words = wordsOf(p);
    if (!words) return null;
    const at = Math.floor(random() * words.length);
    const other = pick(
      pick(p.sentences)
        .split(" ")
        .filter((w) => /^\p{L}{4,}$/u.test(w)),
    );
    if (!other || !/^\p{L}{4,}$/u.test(words[at]!) || words[at] === other) return null;
    words[at] = other;
    return words.join(" ");
  },
  "one word dropped from the middle": (p) => {
    const words = wordsOf(p);
    if (!words || words.length < 8) return null;
    const at = 2 + Math.floor(random() * (words.length - 4));
    if (!/^\p{L}+$/u.test(words[at]!) || words[at] === words[at + 1]) return null;
    words.splice(at, 1);
    return words.join(" ");
  },
};
/** Real words with a changed ending: reported to choose the threshold, not a pass or fail. */
const endingChanged: Case = (p) => {
  const words = wordsOf(p);
  if (!words || words.length < 8) return null;
  const long = words.map((w, i) => [w, i] as const).filter(([w]) => /^\p{L}{6,}$/u.test(w));
  if (long.length === 0) return null;
  const [word, at] = pick(long);
  words[at] = `${word.slice(0, -1)}${word.endsWith("a") ? "e" : "a"}`;
  return words.join(" ");
};

const started = performance.now();
const pages = (await Promise.all(Object.entries(list).map(loadLanguage))).flat();
const fetchedMs = performance.now() - started;

interface Row {
  group: string;
  expected: "match" | "reject" | "close";
  tried: number;
  asExpected: number;
  byLanguage: Record<string, string>;
  wrong: { lang: string; quote: string; found?: string | undefined }[];
}
const rows: Row[] = [];
let matchMs = 0;
let matches = 0;
const run = (group: string, make: Case, expected: Row["expected"], limit?: number) => {
  const row: Row = { group, expected, tried: 0, asExpected: 0, byLanguage: {}, wrong: [] };
  const counts: Record<string, [number, number]> = {};
  for (const page of pages)
    for (let i = 0; i < QUOTES_PER_PAGE; i += 1) {
      const quote = make(page, pages);
      if (!quote) continue;
      const before = performance.now();
      const result = matchQuote(quote, page.index, limit);
      matchMs += performance.now() - before;
      matches += 1;
      const ok =
        expected === "match"
          ? result?.matched === "exact"
          : expected === "close"
            ? result?.matched === "close"
            : result === null;
      const count = (counts[page.lang] ??= [0, 0]);
      count[1] += 1;
      row.tried += 1;
      if (ok) {
        count[0] += 1;
        row.asExpected += 1;
      } else row.wrong.push({ lang: page.lang, quote, found: result?.found });
    }
  for (const [lang, [good, total]] of Object.entries(counts))
    row.byLanguage[lang] = `${good}/${total}`;
  rows.push(row);
};

for (const [name, make] of Object.entries(shouldMatch)) run(name, make, "match");
for (const [name, make] of Object.entries(shouldReject)) run(name, make, "reject");
for (const limit of [0.05, 0.1, 0.15, 0.25]) {
  run(`word ending changed, limit ${limit}`, endingChanged, "close", limit);
  run(
    `one word replaced, limit ${limit}`,
    shouldReject["one word replaced by another from the page"]!,
    "reject",
    limit,
  );
}

const only = process.argv.includes("--wrong");
console.log(`Pages read: ${pages.length} of ${Object.values(list).flat().length}`);
for (const f of failures) console.log(`  FAILED ${f}`);
for (const p of pages)
  console.log(`  ${p.lang} ${String(p.index.tokens.length).padStart(6)} words  ${p.url}`);
console.log(
  `Loading: ${(fetchedMs / 1000).toFixed(1)} s. Matching: ${(matchMs / matches).toFixed(2)} ms per quote\n`,
);
for (const r of rows) {
  console.log(
    `${r.expected.padEnd(7)}${r.group.padEnd(46)}${`${r.asExpected}/${r.tried}`.padStart(9)}  ${JSON.stringify(r.byLanguage)}`,
  );
  if (only)
    for (const w of r.wrong.slice(0, 4))
      console.log("     ", w.lang, JSON.stringify(w.quote), "=>", JSON.stringify(w.found));
}
