import { describe, expect, it } from "vitest";
import { hasSum, inventedSum, isAboutHealth } from "./health.ts";
import { step } from "./samples.ts";
import { buildStep } from "./step-draft.ts";

const refused = (text: string, given = "") => inventedSum(text, given).length > 0;

describe("a sum in a lesson about health", () => {
  it("only matters there", () => {
    expect(isAboutHealth("Medicine Kunskapsprovet för läkare")).toBe(true);
    expect(isAboutHealth("electronics Sensors and circuits")).toBe(false);
  });
  it("is seen in numbers and in words, and not in a blood pressure", () => {
    expect(hasSum("Multiplicera: $5 \\times 100 = 500$")).toBe(true);
    expect(hasSum("Formeln är (Kreatinin / Ålder) $\\times$ 100")).toBe(true);
    expect(hasSum("BT 120/80, eGFR 30 mL/min/1,73m², 10-12 timmar, typ 1 och/eller 2")).toBe(false);
  });
  // The three that a real model wrote.
  it("is refused when nobody gave its formula", () => {
    const real =
      "eGFR = 141 × min(Scr/κ, 1)^α × 0.993^age. eGFR räknas från kreatinin, ålder och kön.";
    expect(refused("Beräkna eGFR: (Kreatinin / Ålder) × 100. 400 / 80 = 5", real)).toBe(true);
    expect(refused("eGFR = (141 - 0.2 × ålder) / kreatinin × 100", real)).toBe(true);
    expect(refused("Risken ökar med 5% för varje år över 50. Hur mycket vid 60?")).toBe(true);
  });
  it("stays with a plain definition, or a formula that was given", () => {
    expect(refused("Risken går från 5 % till 4 %. Beräkna NNT.")).toBe(false);
    expect(refused("Clearance: 100 × 2 / 4 = 50", "Clearance = U × V / P")).toBe(false);
    expect(refused("Clearance: 100 × 2 / 4 = 50", "Clearance = 3 × U × V / P")).toBe(true);
  });
  it("uses only a dose that was given", () => {
    const task = "Barnet väger 4 kg och får 25 mg/kg. Hur många mg?";
    expect(refused(task)).toBe(true);
    expect(refused(task, "Penicillin V 25 mg/kg 3 gånger per dag")).toBe(false);
  });
});

it("a lesson loses the question, and is sent back once for its example", () => {
  const draft = {
    ...step,
    example: { problem: "eGFR of 400 at 80?", parts: ["$400 / 80 = 5$.", "$5 * 100 = 500$."] },
    practice: [
      ...step.practice,
      {
        kind: "numeric",
        prompt: "APTT is 120 s and falls by 40 s. What now?",
        calculation: "120 - 40",
        unit: "s",
        explanation: "Take the fall away from the first value.",
        hints: ["What is left?", "Take 40 away."],
      },
    ],
  };
  const build = (frame: object) => buildStep(draft, "g", 5, [], frame);
  const strict = build({ strict: true, given: "" });
  expect(strict.ok ? [] : strict.errors.join()).toContain("example: it calculates");
  const count = (r: ReturnType<typeof build>) =>
    r.ok ? r.step.blocks.filter((b) => b.type === "practice").length : -1;
  expect(count(build({ given: "" }))).toBe(1);
  // Other subjects calculate as before.
  expect(count(build({}))).toBe(2);
});
