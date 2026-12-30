import { describe, expect, it } from "vitest";
import { agree, checkedExample, solutionProblems, solved, type Worked } from "./example.ts";
import { nothingWrong, solution } from "./samples.ts";

const step = { title: "Thevenin", goal: "Simplify a circuit", text: "" };
const divider: Worked = {
  problem: "12 V feeds 4 ohm in series with 2 ohm. What is the voltage over the 2 ohm?",
  parts: ["The source gives 12 V.", "So the voltage is 12 V."],
};
const says = (...sums: string[]) => ({
  ...solution,
  asksFor: "numbers" as const,
  results: sums.map((calculation) => ({ what: "V", calculation, unit: "V" })),
});
/** Gives one answer after the other. What code refuses is not given again, as when a model gives up. */
const script = (...answers: unknown[]) => {
  const asked: string[] = [];
  const ask: Parameters<typeof checkedExample>[3] = (messages, schema, _max, problems) => {
    asked.push(messages.map((m) => m.content).join("\n"));
    const parsed = schema.safeParse(answers.shift());
    return Promise.resolve(
      parsed.success && problems(parsed.data).length === 0 ? parsed.data : null,
    );
  };
  return { ask, asked, left: answers };
};
const right = {
  wrong: "It is not 12 V.",
  problem: "x".repeat(12),
  parts: ["Divide.", "It is 4 V."],
};

describe("a worked example", () => {
  it("is mended with the result that two solutions reached", async () => {
    const { ask, asked } = script(says("12*2/(4+2)"), says("12/(4+2)*2"), right);
    const now = await checkedExample(divider, step, "en", ask);
    expect(now).toEqual({ problem: divider.problem, parts: right.parts });
    // Whoever solves it does not see the solution of the lesson.
    expect(asked[0]).not.toContain("So the voltage is");
    expect(asked[2]).toContain("12*2/(4+2) = 4 V");
  });
  it("stays the same when nothing is wrong", async () => {
    const old = { ...divider, parts: ["Divide.", "$12 \\times 2 / 6 = 4$ V"] };
    const { ask } = script(says("4"), says("4"), { ...right, wrong: "", parts: old.parts });
    expect(await checkedExample(old, step, "en", ask)).toBe(old);
  });
  it("is mended although the model sees no mistake, when the result is not in it", async () => {
    const { ask } = script(says("4"), says("4"), { ...right, wrong: "" });
    expect((await checkedExample(divider, step, "en", ask))!.parts).toEqual(right.parts);
  });
  it("needs a third solution when two differ", async () => {
    const { ask, left } = script(says("12"), says("4"), says("4.01"), right);
    expect(await checkedExample(divider, step, "en", ask)).toMatchObject({ parts: right.parts });
    expect(left).toEqual([]);
  });
  it("becomes another one when it cannot be solved, and that one is solved too", async () => {
    const no = { ...solution, canBeSolved: "no", doubt: "The circuit is not closed." };
    const other = {
      wrong: "",
      problem: "9 V over 3 ohm. Which current?",
      parts: ["Use the law.", "It is 3 A."],
    };
    const { ask, asked } = script(no, no, other, says("9/3"), says("9/3"), other);
    const now = await checkedExample(divider, step, "en", ask);
    expect(now).toEqual({ problem: other.problem, parts: other.parts });
    expect(asked[2]).toContain("The circuit is not closed.");
  });
  it("becomes another one when two are not sure what is meant, even if they agree", async () => {
    const unsure = (sum: string) => ({ ...says(sum), doubt: "Between which two points?" });
    const { ask, asked } = script(unsure("9"), unsure("9"), right, says("4"), says("4"), right);
    expect(await checkedExample(divider, step, "en", ask)).toMatchObject({ parts: right.parts });
    expect(asked[2]).toContain("Between which two points?");
  });
  it("needs two solutions without a doubt", async () => {
    const guess = { ...says("4"), doubt: "Is the circuit closed?" };
    const { ask, left } = script(says("4"), guess, says("4"), right);
    expect(await checkedExample(divider, step, "en", ask)).toMatchObject({ parts: right.parts });
    expect(left).toEqual([]);
  });
  it("is left out when no two solutions agree", async () => {
    const { ask } = script(says("1"), says("2"), says("3"), nothingWrong, null, null, null);
    expect(await checkedExample(divider, step, "en", ask)).toBeNull();
  });
  it("never keeps a sum that is wrong", async () => {
    const wrong = { ...right, parts: ["$12 \\times 2 / 6 = 5$ V", "It is 4 V."] };
    const { ask } = script(says("4"), says("4"), wrong, null);
    expect(await checkedExample(divider, step, "en", ask)).toBeNull();
  });
  it("is not even solved when it may not be shown, and neither is the next one", async () => {
    const other = {
      wrong: "",
      problem: "A man is dizzy. What first?",
      parts: ["Ask the man.", "Look at him."],
    };
    const refuse = (x: Worked) => (x.problem.includes("dizzy") ? [] : ["it makes up a formula"]);
    const { ask, asked } = script(other, solution, solution, other);
    expect(await checkedExample(divider, step, "en", ask, refuse)).toEqual({
      problem: other.problem,
      parts: other.parts,
    });
    expect(asked[0]).toContain("it makes up a formula");
    const never = script(right);
    expect(await checkedExample(divider, step, "en", never.ask, () => ["no"])).toBeNull();
  });
  it("compares every number that is asked for", () => {
    const [a, b, c] = [says("4", "4/3"), says("4", "1.333"), says("12", "4/3")].map((x) =>
      solved({ ...x, canBeSolved: "yes" }),
    );
    expect(agree(a!, b!)).toBe(true);
    expect(agree(a!, c!)).toBe(false);
    const twice = solved({ ...says("4", "4"), canBeSolved: "yes" });
    expect(agree(twice, a!)).toBe(false);
    expect(agree(a!, twice)).toBe(false);
    expect(agree(a!, solved({ ...solution, canBeSolved: "yes", asksFor: "something_else" }))).toBe(
      false,
    );
    expect(solutionProblems({ ...says("2 V + 3"), canBeSolved: "yes" })).toHaveLength(1);
  });
});
