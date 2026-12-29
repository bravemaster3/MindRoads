import { IntlMessageFormat } from "intl-messageformat";
import en from "./messages/en.json" with { type: "json" };
import { catalogues, directionOf, type MessageKey, type Translator } from "./index.ts";

/**
 * The words around a lesson: its headings, the buttons of a test, the panel of a step. They are in
 * the language of the lesson, not in that of the app. For a language without a catalogue a model
 * translates them, so they are given to it as plain texts, one for each plural form.
 */
const AROUND = /^(?:block|practice|claim|visual|video|test|tell|help|step|sheet|lab\.map)\./;
const MORE: readonly MessageKey[] = [
  "sure.ask",
  "sure.guess",
  "sure.think",
  "sure.sure",
  "road.outcomes",
  "road.start",
  "road.continue",
  "road.map",
  "home.finished",
  "home.progress",
  "alone.title",
  "alone.what",
  "alone.offer",
  "alone.last",
  "alone.intro",
  "alone.start",
  "alone.notYet",
  "alone.allRight",
  "alone.missed",
];
/** The app says these itself, or only the screens for trying things out show these. */
const NOT_SHOWN = /^(?:lab\.map\.(?:title|drawn|label|list)|tell\.(?:reads|by|failed))$/;
export const LESSON_KEYS = (Object.keys(en) as MessageKey[]).filter(
  (k) => (AROUND.test(k) || MORE.includes(k)) && !NOT_SHOWN.test(k),
);

export const hasCatalogue = (tag: string) =>
  Object.hasOwn(catalogues, new Intl.Locale(tag).language);

const pluralIn = (message: string) => /\{(\w+), plural,/.exec(message)?.[1];
const namesIn = (message: string) => [...message.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!);
/** Marked as code, because no model may change what is marked so. */
const hole = (name: string) => `\`${name}\``;
/** One whole number for each plural form of a language, the lowest above zero. */
const samplesOf = (tag: string): Map<string, number> => {
  const rules = new Intl.PluralRules(tag);
  const samples = new Map<string, number>();
  for (let n = 1; n <= 120; n += 1) {
    const form = rules.select(n);
    if (!samples.has(form)) samples.set(form, n);
  }
  return samples;
};
const textFor = (key: MessageKey, sample: number | undefined): string => {
  const message = en[key];
  const plural = pluralIn(message);
  const values: Record<string, string | number> = Object.fromEntries(
    namesIn(message).map((name) => [name, hole(name)]),
  );
  if (plural) values[plural] = sample ?? 2;
  return String(new IntlMessageFormat(message, "en").format(values));
};

/** Every text that has to be translated before the words around a lesson are in this language. */
export const lessonTexts = (tag: string): string[] => {
  if (hasCatalogue(tag)) return [];
  const samples = [...samplesOf(tag).values()];
  return [
    ...new Set(
      LESSON_KEYS.flatMap((key) =>
        pluralIn(en[key]) ? samples.map((n) => textFor(key, n)) : [textFor(key, undefined)],
      ),
    ),
  ];
};

/** Speaks with translated texts, and with another translator where one is missing. */
export const translatorWith = (
  tag: string,
  texts: Readonly<Record<string, string>>,
  otherwise: Translator,
): Translator => {
  const samples = samplesOf(tag);
  const rules = new Intl.PluralRules(tag);
  const numbers = new Intl.NumberFormat(tag);
  return {
    locale: tag,
    direction: directionOf(tag),
    t: (key, values = {}) => {
      const plural = pluralIn(en[key]);
      const count = plural ? Number(values[plural]) : 0;
      const sample = plural ? (samples.get(rules.select(count)) ?? 2) : undefined;
      const text = textFor(key, sample);
      if (!Object.hasOwn(texts, text)) return otherwise.t(key, values);
      // The number goes in first: afterwards a title may have brought numbers of its own.
      const counted = plural
        ? texts[text]!.replace(/\p{Nd}+/u, () => numbers.format(count))
        : texts[text]!;
      return counted.replace(/`(\w+)`/g, (whole, name: string) =>
        Object.hasOwn(values, name) ? String(values[name]) : whole,
      );
    },
  };
};
