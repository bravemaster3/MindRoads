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

/** English and nothing else. "And" is a duck in Danish, but not in a sentence with "using". */
const CLEARLY = new Set("the and with using from how your between into their".split(" "));
/**
 * Titles and goals are too short to count words in, and among French ones a few in English do not
 * weigh enough. One may be the name of something, so two are needed.
 */
export const someInEnglish = (tag: string, texts: readonly string[]): string[] => {
  if (isEnglish(tag)) return [];
  const found = texts.filter((text) => {
    const words = text.toLowerCase().match(/[\p{L}\p{M}']+/gu) ?? [];
    return words.length >= 4 && words.some((w) => CLEARLY.has(w));
  });
  return found.length < 2
    ? []
    : [
        `these are in English, write them in ${languageName(tag)}: ${found
          .slice(0, 4)
          .map((x) => JSON.stringify(x))
          .join(", ")}`,
      ];
};

/** The last line of a question. Small models forget the language while they read. */
export const reminder = (tag: string, except: string): string[] =>
  isEnglish(tag) ? [] : [`Write every text in ${languageName(tag)}. Only ${except}.`];
