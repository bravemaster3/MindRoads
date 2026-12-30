import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { evaluate, midiOf, parseDrawing, parseExpression, Visual } from "./index.ts";

const value = (text: string, values: Record<string, number> = {}) =>
  evaluate(
    parseExpression(
      text,
      Object.keys(values).filter((k) => k !== "x"),
    ),
    values,
  );

describe("formulas", () => {
  it.each([
    ["1 + 2 * 3", 7],
    ["-2^2", -4],
    ["2^3^2", 512],
    ["2^-1", 0.5],
    ["(1 + 2) * 3 / 9", 1],
    ["8 / 4 / 2", 1],
    ["sqrt(16) + abs(-3)", 7],
    ["ln(e) + cos(pi)", 0],
    ["1.5e2", 150],
  ])("%s = %d", (text, result) => expect(value(text)).toBeCloseTo(result));
  it("uses x and the sliders", () => expect(value("a * x^2", { x: 3, a: 2 })).toBe(18));
  it.each(["", "1 +", "(1", "sin", "sin 1", "2x", "y", "1 2", ")"])("refuses %s", (text) =>
    expect(() => parseExpression(text)).toThrow(),
  );
  it("answers or throws an Error for any text, and never hangs", () =>
    fc.assert(
      fc.property(fc.string({ maxLength: 250 }), (text) => {
        try {
          expect(typeof evaluate(parseExpression(text), { x: 1 })).toBe("number");
        } catch (error) {
          expect(error).toBeInstanceOf(Error);
        }
      }),
    ));
});

describe("drawings", () => {
  it("become a tree", () =>
    expect(
      parseDrawing(
        '<svg viewBox="0 0 10 10"><g fill="none"><text x="1">a &amp; b</text></g></svg>',
      ),
    ).toEqual({
      name: "svg",
      attributes: { viewBox: "0 0 10 10" },
      children: [
        {
          name: "g",
          attributes: { fill: "none" },
          children: [{ name: "text", attributes: { x: "1" }, children: ["a & b"] }],
        },
      ],
    }));
  it("reads a hostile path quickly", () => {
    const before = performance.now();
    const list = `${"1 ".repeat(12_000)}x`;
    expect(() =>
      parseDrawing(`<svg viewBox="0 0 1 1"><polygon points="${list}"/></svg>`),
    ).toThrow();
    expect(performance.now() - before).toBeLessThan(500);
  });
});

it("knows the notes", () =>
  expect(["C4", "A4", "Bb3", "F#3", "B4", "E2"].map(midiOf)).toEqual([60, 69, 58, 54, 71, 40]));

describe("visual checks", () => {
  it.each([
    [
      "a tree with two centres",
      {
        type: "mindmap",
        nodes: [
          { key: "a", label: "A" },
          { key: "b", label: "B" },
        ],
      },
    ],
    [
      "a message to nobody",
      {
        type: "sequence",
        actors: [
          { key: "a", label: "A" },
          { key: "b", label: "B" },
        ],
        messages: [{ from: "a", to: "c", label: "x", reply: false }],
      },
    ],
    [
      "a key outside the keyboard",
      { type: "keyboard", from: "C4", to: "C5", pressed: [{ note: "C6" }] },
    ],
    [
      "a keyboard that starts on a black key",
      { type: "keyboard", from: "C#4", to: "C5", pressed: [] },
    ],
    [
      "a dot on a missing string",
      {
        type: "fretboard",
        strings: ["G4", "C4", "E4", "A4"],
        firstFret: 1,
        frets: 4,
        dots: [{ string: 4, fret: 1 }],
        muted: [],
      },
    ],
    [
      "a photograph from elsewhere",
      {
        type: "image",
        author: "a",
        licence: "b",
        from: { kind: "commons", page: "https://example.org/wiki/File:X.jpg" },
      },
    ],
  ])("refuses %s", (_, spec) => expect(Visual.safeParse(spec).success).toBe(false));
});
