export const languageName = (tag: string) =>
  new Intl.DisplayNames(["en"], { type: "language" }).of(tag) ?? tag;

const isEnglish = (tag: string) => /^en\b/i.test(tag);

/** Frequent in every English text, and hardly ever a word of another language. */
const ENGLISH = new Set(
  "the and of with this that these those from are were was which when they their you your it its not by".split(
    " ",
  ),
);

/**
 * The sources are mostly English, and small models slide into the language they read. In English
 * lessons 7% to 20% of the words are in the list above, in French ones none.
 */
export const slidIntoEnglish = (tag: string, texts: readonly string[]): string[] => {
  if (isEnglish(tag)) return [];
  const words = texts
    .join(" ")
    .toLowerCase()
    .match(/[\p{L}\p{M}']+/gu);
  return words && words.filter((w) => ENGLISH.has(w)).length / words.length > 0.05
    ? [`this is in English. Write every text for the learner again in ${languageName(tag)}`]
    : [];
};

/** The last line of a question. Small models forget the language while they read. */
export const reminder = (tag: string, except: string): string[] =>
  isEnglish(tag) ? [] : [`Write every text in ${languageName(tag)}. Only ${except}.`];
