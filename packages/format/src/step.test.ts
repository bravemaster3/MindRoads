import { describe, expect, it } from "vitest";
import { Block, Claim, Exercise, Inline, Step, Visual, newId, stepJsonSchema } from "./index.ts";

const step = () => {
  const claim = newId();
  return {
    id: newId(),
    title: "Falling around the Earth",
    goal: "Explain why an orbit is a fall",
    minutes: 15,
    blocks: [
      { id: newId(), type: "predict", question: "What pulls on the station?", reveal: "Gravity." },
      { id: newId(), type: "text", body: `Gravity still acts there. [[claim:${claim}]]` },
    ],
    claims: [{ id: claim, text: "Gravity acts in orbit", status: "unsourced", evidence: [] }],
  };
};

describe("Step", () => {
  it("accepts a valid step", () => expect(Step.safeParse(step()).success).toBe(true));
  it("rejects a reference to a missing claim", () =>
    expect(Step.safeParse({ ...step(), claims: [] }).success).toBe(false));
  it("rejects unknown fields", () =>
    expect(Step.safeParse({ ...step(), script: "alert(1)" }).success).toBe(false));
  it("exports a JSON schema", () => expect(stepJsonSchema()).toHaveProperty("properties.blocks"));
});

describe("Inline", () => {
  it.each([
    "<script>alert(1)</script>",
    "<img src=x onerror=alert(1)>",
    "[x](javascript:alert(1))",
    "[x](data:text/html,1)",
    "[x](http://example.org)",
  ])("rejects %s", (text) => expect(Inline.safeParse(text).success).toBe(false));
  it.each(["If $a < b$ and `<T>` then", "[x](https://example.org)", "3 < 4 and 5 > 2"])(
    "accepts %s",
    (text) => expect(Inline.safeParse(text).success).toBe(true),
  );
});

describe("cross checks", () => {
  const base = { prompt: "p", hints: ["a", "b"], explanation: "e" };
  it("rejects a choice answer that does not exist", () =>
    expect(
      Exercise.safeParse({
        ...base,
        kind: "choice",
        data: { options: ["a", "b"] },
        answer: { correct: [2] },
      }).success,
    ).toBe(false));
  it("rejects supported claims without evidence", () =>
    expect(
      Claim.safeParse({ id: newId(), text: "t", status: "supported", evidence: [] }).success,
    ).toBe(false));
  it("rejects edges to missing nodes", () =>
    expect(
      Visual.safeParse({
        type: "concept_map",
        nodes: [
          { key: "a", label: "A" },
          { key: "b", label: "B" },
        ],
        edges: [{ from: "a", to: "z" }],
      }).success,
    ).toBe(false));
  it("rejects a visual without alt text", () =>
    expect(
      Block.safeParse({
        id: newId(),
        type: "visual",
        visual: { type: "formula", tex: "x" },
        caption: "",
        altText: "",
      }).success,
    ).toBe(false));
});
