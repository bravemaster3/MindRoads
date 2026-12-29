import { expect, it } from "vitest";
import { isPassage, placeOf, wholeWords, wordAt } from "./words.ts";

it("finds whole words only, in any case and any script", () => {
  expect(placeOf("Vid migrän ges vila", "Migrän")).toBe(4);
  expect(placeOf("Migränanfall", "migrän")).toBe(-1);
  expect(placeOf("en hjärtsvikt.", "hjärtsvikt")).toBe(3);
  expect(placeOf("Use C++ (fast)", "C++")).toBe(4);
  expect(placeOf("这是头痛的原因", "头痛")).toBe(2);
  expect(placeOf("anything", " ")).toBe(-1);
});

it("finds the word at a place, with the expressions around it", () => {
  const text = "Vila hjälper. Vid akut hjärtsvikt, ge syrgas.";
  expect(wordAt(text, text.indexOf("svikt"), "sv")).toMatchObject({
    // Nothing goes over the comma or the full stop.
    expressions: ["Vid akut hjärtsvikt", "akut hjärtsvikt", "hjärtsvikt"],
    sentence: "Vid akut hjärtsvikt, ge syrgas.",
  });
  expect(wordAt("5 mg", 0, "sv")).toBeNull();
  expect(wordAt("a , b", 2, "sv")).toBeNull();
  expect(wordAt("医生检查病人", 1, "zh")?.expressions).toEqual(["医生"]);
});

it("takes whole words from a selection, and knows a sentence from an expression", () => {
  expect(wholeWords("Vid ak", "ut hjärts", "vikt, ge")).toBe("akut hjärtsvikt");
  expect(wholeWords("Vid ", " akut hjärtsvikt, ", "ge")).toBe("akut hjärtsvikt");
  const sentence = "Vid akut hjärtsvikt ger man syrgas.";
  expect(wholeWords("Vila. ", sentence, " Sedan")).toBe(sentence);
  expect(isPassage(sentence)).toBe(true);
  expect(isPassage("akut hjärtsvikt")).toBe(false);
  expect(isPassage("医生检查病人的心脏和肺")).toBe(true);
  expect(wholeWords("医生", "检查", "病人")).toBe("检查");
});
