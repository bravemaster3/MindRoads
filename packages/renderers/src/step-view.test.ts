import type { Exercise } from "@mindroads/format";
import { expect, it } from "vitest";
import { parseExpression } from "@mindroads/format";
import { sequenceSource } from "./draw.ts";
import { parseInline, parseSpans } from "./inline.tsx";
import { curvePath, ticks } from "./plot.tsx";
import { isRight } from "./step-view.tsx";

const base = { prompt: "", hints: ["", ""], explanation: "" };
const choice = (correct: number[]): Exercise => ({
  ...base,
  kind: "choice",
  data: { options: ["a", "b", "c"] },
  answer: { correct },
});
const numeric = (value: number, tolerance: number): Exercise => ({
  ...base,
  kind: "numeric",
  data: { unit: "" },
  answer: { value, tolerance },
});

it("marks a choice only when it is complete and has nothing extra", () => {
  expect(isRight(choice([0, 2]), [2, 0])).toBe(true);
  for (const given of [[0], [0, 1], [0, 1, 2], []])
    expect(isRight(choice([0, 2]), given)).toBe(false);
});
it("marks a number within its tolerance", () => {
  expect(isRight(numeric(7.12, 0.02), [7.1])).toBe(true);
  expect(isRight(numeric(7.12, 0.02), [7.2])).toBe(false);
  expect(isRight(numeric(0.3, 0), [0.1 + 0.2])).toBe(true);
  expect(isRight(numeric(2, 0), [])).toBe(false);
});

it("marks written words, an order and pairs", () => {
  const words: Exercise = {
    ...base,
    kind: "short_answer",
    data: { maxWords: 2 },
    answer: { accepted: ["Ohm's law"] },
  };
  expect(isRight(words, [], " ohm\u2019s  LAW. ")).toBe(true);
  expect(isRight(words, [], "")).toBe(false);
  const order: Exercise = {
    ...base,
    kind: "order",
    data: { items: ["b", "a", "b"] },
    answer: { order: [1, 0, 2] },
  };
  // The two that read the same can change places.
  expect(isRight(order, [1, 2, 0])).toBe(true);
  expect(isRight(order, [0, 1, 2])).toBe(false);
  expect(isRight(order, [1])).toBe(false);
  const match: Exercise = {
    ...base,
    kind: "match",
    data: { left: ["1", "2"], right: ["two", "one"] },
    answer: {
      pairs: [
        [0, 1],
        [1, 0],
      ],
    },
  };
  expect(isRight(match, [1, 0])).toBe(true);
  expect(isRight(match, [0, 1])).toBe(false);
  expect(isRight(match, [1, -1])).toBe(false);
});

it("reads the restricted Markdown", () => {
  expect(parseSpans("a **b *c*** `<i>` $x<y$ [[claim:1]] [d](https://e.org)")).toEqual([
    { kind: "text", text: "a " },
    {
      kind: "strong",
      children: [
        { kind: "text", text: "b " },
        { kind: "em", children: [{ kind: "text", text: "c" }] },
      ],
    },
    { kind: "text", text: " " },
    { kind: "code", text: "<i>" },
    { kind: "text", text: " " },
    { kind: "maths", tex: "x<y", wide: false },
    { kind: "text", text: " " },
    { kind: "claim", id: "1" },
    { kind: "text", text: " " },
    { kind: "link", href: "https://e.org", children: [{ kind: "text", text: "d" }] },
  ]);
  expect(parseInline("one\ntwo\n\n- a\n- b\n1. c").map((p) => p.kind)).toEqual([
    "paragraph",
    "list",
    "list",
  ]);
  expect(parseSpans("[x](javascript:alert(1))")).toEqual([
    { kind: "text", text: "[x](javascript:alert(1))" },
  ]);
});

it("plots break where there is no value", () => {
  const spec: { x: [number, number]; y: [number, number] } = { x: [-1, 1], y: [-2, 2] };
  const path = (formula: string) =>
    curvePath(parseExpression(formula), spec, {}, (x, y) => [x, y]).match(/M/g)?.length;
  expect(path("x")).toBe(1);
  expect(path("1 / x")).toBe(2);
  expect(path("sqrt(-1 - x^2)")).toBeUndefined();
});
it("chooses round numbers for an axis", () => {
  expect(ticks(0, 1)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
  expect(ticks(-6, 6)).toEqual([-5, 0, 5]);
});

it("a message cannot add a Mermaid instruction", () => {
  const source = sequenceSource({
    type: "sequence",
    actors: [
      { key: "a", label: "A\nparticipant evil" },
      { key: "b", label: "B; loop" },
    ],
    messages: [{ from: "a", to: "b", label: "x\nlink a_a: y @ https://example.org", reply: false }],
  });
  expect(source.split("\n")).toHaveLength(4);
  expect(source).not.toContain("https:");
});
