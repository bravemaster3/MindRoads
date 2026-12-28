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
