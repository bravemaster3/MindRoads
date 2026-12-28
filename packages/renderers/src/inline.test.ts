import { expect, it } from "vitest";
import { parseSpans, withWords, type Span } from "./inline.tsx";

const flat = (spans: readonly Span[]): string =>
  spans
    .map((s) =>
      s.kind === "gloss"
        ? ` <${s.text}>`
        : "children" in s
          ? flat(s.children)
          : "text" in s
            ? s.text
            : "",
    )
    .join("");
const shown = (text: string, words: [string, string][]) =>
  flat(withWords(parseSpans(text), text, words));

it("puts a word after the first place of its term, and leaves code alone", () => {
  expect(
    shown("`stroke` and **stroke**, then stroke", [["stroke", "accident vasculaire cérébral"]]),
  ).toBe("stroke and stroke <accident vasculaire cérébral>, then stroke");
});
it("prefers the longer of two terms", () => {
  expect(
    shown("Akut hjärtsvikt är inte hjärtsvikt", [
      ["hjärtsvikt", "insuffisance cardiaque"],
      ["akut hjärtsvikt", "insuffisance aiguë"],
    ]),
  ).toBe("Akut hjärtsvikt <insuffisance aiguë> är inte hjärtsvikt <insuffisance cardiaque>");
});
it("does not repeat a word that the text has already", () => {
  expect(shown("**Migrän (Migraine)**", [["migrän", "migraine"]])).toBe("Migrän (Migraine)");
});
