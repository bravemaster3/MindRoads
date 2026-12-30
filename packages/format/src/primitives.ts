import { z } from "zod";
import { ulid } from "ulid";

export const Id = z.string().regex(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/, "must be a ULID");
export type Id = z.infer<typeof Id>;
export const newId = (): Id => ulid();

export const Hash = z.string().regex(/^sha256:[0-9a-f]{64}$/, "must be a sha256 hash");
export type Hash = z.infer<typeof Hash>;

/** BCP 47 language tag. Intl does the real validation. */
export const Lang = z.string().refine((tag) => {
  try {
    return Intl.getCanonicalLocales(tag).length === 1;
  } catch {
    return false;
  }
}, "must be a BCP 47 language tag");
export type Lang = z.infer<typeof Lang>;

/**
 * Restricted Markdown. HTML is refused at the door (hard rule 4), except inside code spans and
 * maths, where "<" is ordinary content. Renderers must still never interpret it as HTML.
 */
const HTML_TAG = /<\/?[a-z][^>]*>|<!--/i;
const LINK_TARGET = /\]\(\s*<?([^)\s>]*)/g;
const stripLiteral = (text: string) =>
  text.replace(/`[^`]*`/g, "").replace(/\$\$[\s\S]*?\$\$|\$[^$\n]*\$/g, "");

export const Inline = z.string().superRefine((text, ctx) => {
  const prose = stripLiteral(text);
  if (HTML_TAG.test(prose)) ctx.addIssue({ code: "custom", message: "HTML is not allowed" });
  for (const match of prose.matchAll(LINK_TARGET)) {
    if (!/^(https:\/\/|mailto:)/i.test(match[1] ?? ""))
      ctx.addIssue({ code: "custom", message: "links must use https or mailto" });
  }
});
export type Inline = z.infer<typeof Inline>;

export const HttpsUrl = z.url({ protocol: /^https?$/ });

export const wordCount = (text: string, locale = "und"): number => {
  let words = 0;
  for (const part of new Intl.Segmenter(locale, { granularity: "word" }).segment(text))
    if (part.isWordLike) words += 1;
  return words;
};
