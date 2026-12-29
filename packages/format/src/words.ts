/** Written without spaces between words, so a word has no visible end. */
const JOINED =
  /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}]/u;

/** Where a word stands in a text, as a whole word and in any case, or -1. */
export const placeOf = (text: string, word: string): number => {
  if (!word.trim()) return -1;
  const plain = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const before = JOINED.test(word[0]!) ? "" : "(?<![\\p{L}\\p{M}\\p{N}])";
  const after = JOINED.test(word.at(-1)!) ? "" : "(?![\\p{L}\\p{M}\\p{N}])";
  return text.search(new RegExp(`${before}${plain}${after}`, "iu"));
};

const MOST_WORDS = 4;
/**
 * The word at a place in a text and the expressions around it, the longest first and the word
 * itself last. Null where no word is.
 */
export const wordAt = (
  text: string,
  at: number,
  language: string,
): { expressions: string[]; sentence: string; from: number; to: number } | null => {
  const joined = JOINED.test(text);
  const words = joined
    ? [...new Intl.Segmenter(language, { granularity: "word" }).segment(text)].flatMap((x) =>
        x.isWordLike ? [{ text: x.segment, from: x.index, to: x.index + x.segment.length }] : [],
      )
    : [...text.matchAll(/[\p{L}\p{M}\p{N}]+(?:[-\u2010\u2011'\u2019][\p{L}\p{M}\p{N}]+)*/gu)].map(
        (m) => ({ text: m[0], from: m.index, to: m.index + m[0].length }),
      );
  const here = words.findIndex((x) => x.from <= at && at <= x.to);
  const word = words[here];
  if (!word || !/\p{L}/u.test(word.text)) return null;
  const expressions: string[] = [];
  for (let size = joined ? 1 : MOST_WORDS; size >= 1; size -= 1)
    for (let first = Math.max(0, here - size + 1); first <= here; first += 1) {
      const some = words.slice(first, first + size);
      // Only a space may stand between the words of one expression.
      const together = some.every(
        (x, i) => i === 0 || /^\s+$/.test(text.slice(some[i - 1]!.to, x.from)),
      );
      if (some.length === size && together) expressions.push(some.map((x) => x.text).join(" "));
    }
  const sentence = [
    ...new Intl.Segmenter(language, { granularity: "sentence" }).segment(text),
  ].find((x) => x.index <= word.from && word.from < x.index + x.segment.length);
  return {
    expressions: [...new Set(expressions)],
    sentence: (sentence?.segment ?? word.text).replace(/\s+/g, " ").trim().slice(0, 400),
    from: word.from,
    to: word.to,
  };
};

/** More than this is no question about a few words, but somebody who selected the page. */
export const MOST_PICKED = 1000;
/** A sentence or a part of one, which no dictionary has. */
export const isPassage = (text: string): boolean =>
  text.length > 80 || (JOINED.test(text) ? text.length > 8 : text.split(/\s+/).length > 5);
/** A selection, with the rest of a word that was cut at either end. */
export const wholeWords = (before: string, selected: string, after: string): string => {
  const letter = /[\p{L}\p{M}\p{N}]/u;
  const joined = JOINED.test(selected);
  const head =
    !joined && letter.test(selected[0] ?? "") ? /[\p{L}\p{M}\p{N}]*$/u.exec(before)![0] : "";
  const tail =
    !joined && letter.test(selected.at(-1) ?? "") ? /^[\p{L}\p{M}\p{N}]*/u.exec(after)![0] : "";
  const text = (head + selected + tail).replace(/\s+/g, " ").trim();
  // The full stop belongs to a sentence, and not to a word.
  return isPassage(text) ? text : text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, "");
};
