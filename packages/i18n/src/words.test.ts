import { describe, expect, it } from "vitest";
import { createTranslator, lessonTexts, LESSON_KEYS, translatorWith } from "./index.ts";

const app = createTranslator("fr");
/** As if somebody had translated every text. */
const all = (tag: string) =>
  Object.fromEntries(lessonTexts(tag).map((text) => [text, `<${text}>`] as const));

describe("the words around a lesson", () => {
  it("need no model for a language with a catalogue", () => {
    expect(lessonTexts("en")).toEqual([]);
    expect(lessonTexts("fr-CA")).toEqual([]);
  });
  it.each(["sv", "pl", "ar", "ja"])("are all there in %s", (tag) => {
    const { t, locale } = translatorWith(tag, all(tag), app);
    expect(locale).toBe(tag);
    for (const key of LESSON_KEYS)
      for (const count of [1, 2, 5, 22]) {
        const values = Object.fromEntries(
          "done count number total title goal value tolerance slot label status right stage author licence reason"
            .split(" ")
            .map((name) => [name, count]),
        );
        const text = t(key, values);
        expect(text, key).toMatch(/^<.*>$/s);
        expect(text, key).not.toContain("`");
      }
  });
  it("use the plural form and the digits of the language", () => {
    const texts = {
      "About 1 minute.": "Około 1 minuty.",
      "About 2 minutes.": "Około 2 minut (kilka).",
      "About 5 minutes.": "Około 5 minut.",
    };
    const { t } = translatorWith("pl", texts, app);
    expect(t("step.minutes", { count: 1 })).toBe("Około 1 minuty.");
    expect(t("step.minutes", { count: 23 })).toBe("Około 23 minut (kilka).");
    expect(t("step.minutes", { count: 12 })).toBe("Około 12 minut.");
  });
  it("keep the numbers in a title apart from the count", () => {
    const texts = { "Next: `title`": "Nästa: `title`" };
    expect(translatorWith("sv", texts, app).t("step.next", { title: "Steg 2 av $& 3" })).toBe(
      "Nästa: Steg 2 av $& 3",
    );
  });
  it("are those of the app while they are not translated", () => {
    expect(translatorWith("sv", {}, app).t("block.example")).toBe(app.t("block.example"));
  });
});
