import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { canonicalJson, hashOf } from "./index.ts";

describe("canonical JSON", () => {
  it("follows the example in RFC 8785", () =>
    expect(
      canonicalJson({
        numbers: [Number("333333333.33333329"), 1e30, 4.5, 2e-3, 0.000000000000000000000000001],
        string: "\u20ac$\u000F\u000aA'\u0042\u0022\u005c\\\"/",
        literals: [null, true, false],
      }),
    ).toBe(
      '{"literals":[null,true,false],"numbers":[333333333.3333333,1e+30,4.5,0.002,1e-27],"string":"€$\\u000f\\nA\'B\\"\\\\\\\\\\"/"}',
    ));
  it("sorts keys by UTF-16 units, as the RFC asks", () =>
    expect(
      Object.values(
        JSON.parse(
          canonicalJson({
            "\u20ac": "Euro",
            "\r": "Return",
            "\ufb33": "Dalet",
            "1": "One",
            "\ud83d\ude00": "Smile",
            "\u0080": "Control",
            "\u00f6": "O",
          }).replace('"1"', '"_1"'),
        ) as object,
      ),
    ).toEqual(["Return", "One", "Control", "O", "Euro", "Smile", "Dalet"]));
  it("gives the known hash of an empty object", async () =>
    expect(await hashOf({})).toBe(
      "sha256:44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a",
    ));
  it("refuses what JSON cannot hold", () => {
    for (const bad of [NaN, Infinity, undefined, () => 1, "\ud800", { "\ud800": 1 }])
      expect(() => canonicalJson(bad)).toThrow(TypeError);
  });
  it("does not depend on key order and keeps every value", () =>
    fc.assert(
      fc.property(fc.dictionary(fc.string({ unit: "grapheme" }), fc.jsonValue()), (value) => {
        const turned = Object.fromEntries(Object.entries(value).reverse());
        expect(canonicalJson(turned)).toBe(canonicalJson(value));
        // JSON has no minus zero.
        expect(JSON.parse(canonicalJson(value))).toEqual(JSON.parse(JSON.stringify(value)));
      }),
    ));
});
