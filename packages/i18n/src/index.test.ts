import { describe, expect, it } from "vitest";
import { catalogues, createTranslator, directionOf, type MessageKey } from "./index.ts";

const english = Object.entries(catalogues["en"]!) as [MessageKey, string][];
/** SPEC 9.1, "never shown in the interface". */
const FORBIDDEN =
  /\b(commit(s|ted)?|hash(es)?|fork(s|ed)?|pull requests?|PRs?|merge(s|d)?|merge requests?|diffs?|branch(es)?|maintainers?|contributors?|issues?|revert(s|ed)?|reset|conflicts?|repo(s|sitory)?)\b/i;
/** SPEC 11, words kept for an Advanced section. */
const TECHNICAL = /\b(tokens?|inference|quanti[sz]ation|context window|embeddings?)\b/i;
const argumentsIn = (text: string) =>
  [...text.matchAll(/\{(\w+)(?=[,}])/g)].map((m) => m[1]).sort();

describe("English messages", () => {
  it.each(english)("%s uses plain words", (key, text) => {
    expect(text).not.toMatch(FORBIDDEN);
    if (!key.startsWith("advanced.")) expect(text).not.toMatch(TECHNICAL);
  });
});

describe.each(Object.entries(catalogues))("%s catalogue", (locale, messages) => {
  it("has every message, with the same values", () => {
    expect(Object.keys(messages).sort()).toEqual(english.map(([k]) => k).sort());
    for (const [key, text] of english)
      expect(argumentsIn(messages[key]!), key).toEqual(argumentsIn(text));
  });
  it("parses and has no long dashes", () => {
    const { t } = createTranslator(locale);
    for (const [key, text] of Object.entries(messages) as [MessageKey, string][]) {
      expect(text, key).not.toMatch(/[\u2013\u2014]/);
      const values = Object.fromEntries(argumentsIn(text).map((name) => [name!, 2]));
      expect(t(key, values).length, key).toBeGreaterThan(0);
    }
  });
});

it("knows the writing direction", () => {
  expect(["ar", "he", "fa", "ur"].map(directionOf)).toEqual(["rtl", "rtl", "rtl", "rtl"]);
  expect(["en", "fr", "ja", "ee"].map(directionOf)).toEqual(["ltr", "ltr", "ltr", "ltr"]);
});
it("falls back to English for a language without messages", () =>
  expect(createTranslator("sv").locale).toBe("en"));
