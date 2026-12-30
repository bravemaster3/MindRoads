import { describe, expect, it } from "vitest";
import { extractPage, indexPage, matchQuote } from "./index.ts";

const page = indexPage(
  [
    "At 400 km, gravity is still about 90% as strong as on the surface.[12]",
    "The drug does not increase the risk of hypothermia in healthy adults.",
    "The probe measured −5 °C, a “remarkably” stable temperature.",
    "L’eau bout à 100 °C au niveau de la mer.",
    "光合作用は、光エネルギーを化学エネルギーに変換する過程である。",
  ].join("\n"),
);
const match = (quote: string) => matchQuote(quote, page)?.matched ?? null;

describe("matchQuote", () => {
  it.each([
    "gravity is still about 90% as strong",
    "GRAVITY  is still\nabout 90% as strong as on the surface",
    'The probe measured -5 °C, a "remarkably" stable temperature.',
    "L'eau bout à 100 °C au niveau",
    "光エネルギーを化学エネルギーに変換する",
  ])("finds %s", (quote) => expect(match(quote)).toBe("exact"));

  it("accepts a changed ending as close", () =>
    expect(match("The drug does not increases the risk of hypothermia in healthy")).toBe("close"));

  it.each([
    ["changed number", "gravity is still about 80% as strong as on the surface"],
    ["lost sign", "The probe measured 5 °C, a remarkably stable temperature"],
    ["lost negation", "The drug does increase the risk of hypothermia in healthy adults"],
    ["opposite word", "The drug does not decrease the risk of hypothermia in healthy adults"],
    ["opposite prefix", "does not increase the risk of hyperthermia in healthy adults"],
    ["one changed character", "光エネルギーを電学エネルギーに変換する"],
    ["too short to mean anything", "The drug does"],
    ["empty", ""],
    ["joined pieces", "The drug does not ... healthy adults"],
  ])("rejects a %s", (_, quote) => expect(match(quote)).toBeNull());

  it("gives the surrounding line to the judge", () =>
    expect(matchQuote("does not increase the risk", page)?.context).toMatch(
      /^The drug.*adults\.$/,
    ));
});

describe("extractPage", () => {
  it("keeps the lines and indents of example code", () => {
    const { text } = extractPage(
      `<html><body><article><p>${"Some words about loops. ".repeat(20)}</p><pre><code>for x in y:\n\n    <b>print</b>(x)\n</code></pre><p>After.</p></article></body></html>`,
    );
    expect(text).toContain("for x in y:\n    print(x)\nAfter.");
  });
  it("keeps blocks apart and drops scripts and reference marks", () => {
    const { text } = extractPage(
      `<html><body><ul><li>One</li><li>Two</li></ul><script>bad()</script>
       <p>Water boils<sup class="reference">[1]</sup> at 100 degrees.</p></body></html>`,
    );
    expect(text).toBe("One\nTwo\nWater boils at 100 degrees.");
  });
});
