/**
 * Decides, without any AI, whether a quote really occurs in a page (SPEC 7.4 step 3).
 *
 * exact: the same words, numbers and symbols in the same order. Spacing, case, punctuation and
 *        Unicode form are ignored.
 * close: as exact, but a small share of the words may differ in their ending or accents. Words
 *        may never be added, dropped or replaced, and numbers may never change, because one
 *        missing "not" or one wrong digit reverses a fact.
 */
export interface QuoteMatch {
  matched: "exact" | "close";
  /** Text of the page at the place that matched. */
  found: string;
  /** The surrounding line, for the judge. */
  context: string;
}

/** Largest share of words that may differ. Measured in evals/quote-matching. */
export const CLOSE_MAX_CHANGED = 0.1;
const MIN_WORDS = 4;
const MIN_CHARACTERS_UNSPACED = 8;
const MIN_SHARED_PREFIX = 0.6;

const UNSPACED =
  "\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Thai}\\p{Script=Lao}\\p{Script=Khmer}\\p{Script=Myanmar}";
const TOKEN = new RegExp(
  [
    `[${UNSPACED}]\\p{M}*`,
    // A sign belongs to a number only when it is not a hyphen between words or a range.
    "(?<![\\p{L}\\p{N}])[-\u2212]?\\p{N}+(?:[.,]\\p{N}+)*",
    "\\p{N}+(?:[.,]\\p{N}+)*",
    `(?:(?![${UNSPACED}])\\p{L}\\p{M}*)+`,
    "[\\p{S}%\u2030]",
  ].join("|"),
  "gu",
);
const UNSPACED_ONE = new RegExp(`^[${UNSPACED}]`, "u");

interface Token {
  value: string;
  start: number;
  end: number;
}

const clean = (text: string) =>
  text
    .normalize("NFC")
    .replace(/[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, "")
    .replace(/[`\u00B4]/g, "'")
    .replace(/\[\d{1,3}\]/g, " ");

const tokenise = (text: string): Token[] =>
  Array.from(text.matchAll(TOKEN), (m) => ({
    value: m[0].normalize("NFKC").toLowerCase().replace("\u2212", "-"),
    start: m.index,
    end: m.index + m[0].length,
  }));

const fold = (word: string) => word.normalize("NFD").replace(/\p{M}/gu, "");

const nearlySame = (a: string, b: string): boolean => {
  if (!/^\p{L}/u.test(a) || !/^\p{L}/u.test(b)) return false;
  if (UNSPACED_ONE.test(a) || UNSPACED_ONE.test(b)) return false;
  const [x, y] = [fold(a), fold(b)];
  if (x === y) return true;
  const longest = Math.max(x.length, y.length);
  if (longest < 4) return false;
  let shared = 0;
  while (shared < x.length && x[shared] === y[shared]) shared += 1;
  return shared / longest >= MIN_SHARED_PREFIX;
};

export interface PageIndex {
  text: string;
  tokens: Token[];
  /** Where each word occurs. */
  places: Map<string, number[]>;
}
export const indexPage = (text: string): PageIndex => {
  const cleaned = clean(text);
  const tokens = tokenise(cleaned);
  const places = new Map<string, number[]>();
  tokens.forEach(({ value }, at) => {
    const known = places.get(value);
    if (known) known.push(at);
    else places.set(value, [at]);
  });
  return { text: cleaned, tokens, places };
};

export const matchQuote = (
  quote: string,
  page: PageIndex,
  maxChanged = CLOSE_MAX_CHANGED,
): QuoteMatch | null => {
  const wanted = tokenise(clean(quote)).map((t) => t.value);
  const unspaced = wanted.filter((t) => UNSPACED_ONE.test(t)).length;
  const enough =
    unspaced > wanted.length / 2
      ? wanted.length >= MIN_CHARACTERS_UNSPACED
      : wanted.length >= MIN_WORDS;
  if (!enough) return null;

  const allowed = Math.floor(wanted.length * maxChanged);
  // At most "allowed" words differ, so one of the first allowed + 1 words must be unchanged.
  const starts = new Set<number>();
  for (let i = 0; i <= allowed; i += 1)
    for (const place of page.places.get(wanted[i]!) ?? []) starts.add(place - i);

  let best: { at: number; changed: number } | null = null;
  for (const at of starts) {
    if (at < 0 || at + wanted.length > page.tokens.length) continue;
    const limit = best ? best.changed - 1 : allowed;
    let changed = 0;
    let i = 0;
    for (; i < wanted.length; i += 1) {
      const have = page.tokens[at + i]!.value;
      if (have === wanted[i]) continue;
      changed += 1;
      if (changed > limit || !nearlySame(have, wanted[i]!)) break;
    }
    if (i === wanted.length) {
      best = { at, changed };
      if (changed === 0) break;
    }
  }
  if (!best) return null;
  const start = page.tokens[best.at]!.start;
  const end = page.tokens[best.at + wanted.length - 1]!.end;
  const lineEnd = page.text.indexOf("\n", end);
  return {
    matched: best.changed === 0 ? "exact" : "close",
    found: page.text.slice(start, end),
    context: page.text.slice(
      page.text.lastIndexOf("\n", start) + 1,
      lineEnd === -1 ? page.text.length : lineEnd,
    ),
  };
};
