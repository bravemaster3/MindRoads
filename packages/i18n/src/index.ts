import { IntlMessageFormat } from "intl-messageformat";
import en from "./messages/en.json" with { type: "json" };
import fr from "./messages/fr.json" with { type: "json" };

export * from "./app.ts";
export * from "./languages.ts";
export * from "./words.ts";

export type MessageKey = keyof typeof en;
export const catalogues: Record<string, Partial<Record<MessageKey, string>>> = { en, fr };
export const interfaceLanguages = Object.keys(catalogues);

export type Direction = "ltr" | "rtl";
export const directionOf = (tag: string): Direction => {
  const locale = new Intl.Locale(tag) as Intl.Locale & {
    getTextInfo?: () => { direction: Direction };
    textInfo?: { direction: Direction };
  };
  const known = (locale.getTextInfo?.() ?? locale.textInfo)?.direction;
  if (known) return known;
  return /^(Arab|Hebr|Syrc|Thaa|Nkoo|Adlm|Rohg)$/.test(locale.maximize().script ?? "")
    ? "rtl"
    : "ltr";
};

export interface Translator {
  locale: string;
  direction: Direction;
  t: (key: MessageKey, values?: Record<string, string | number>) => string;
}

export const createTranslator = (requested: string): Translator => {
  const language = new Intl.Locale(requested).language;
  const locale = catalogues[language] ? requested : "en";
  const messages = catalogues[new Intl.Locale(locale).language] ?? en;
  const cache = new Map<MessageKey, IntlMessageFormat>();
  return {
    locale,
    direction: directionOf(locale),
    t: (key, values) => {
      let format = cache.get(key);
      if (!format) {
        const own = messages[key];
        format = new IntlMessageFormat(own ?? en[key], own ? locale : "en");
        cache.set(key, format);
      }
      return String(format.format(values));
    },
  };
};
