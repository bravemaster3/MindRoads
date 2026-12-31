import { newId, type Block, type Content } from "@mindroads/format";
import { beforeEach, expect, it } from "vitest";
import { makeContent, makeStep, textBlock } from "../../format/src/testing.ts";
import {
  changesIn,
  isStillLooked,
  leaveFixes,
  lessonsLeft,
  linesOf,
  markLooked,
  newCheck,
  propose,
  readCheck,
  takeFixes,
  waitingFixes,
  type Check,
} from "./assist.ts";
import { projectOf, type Project } from "./project.ts";

let p: Project;
let check: Check;
let content: Content;
const question: Block = {
  id: newId(),
  type: "practice",
  exercise: {
    kind: "choice",
    prompt: "What reverses heparin?",
    hints: ["Think of fish.", "It starts with P."],
    explanation: "Protamine binds heparin.",
    data: { options: ["Vitamin K", "Protamine"] },
    answer: { correct: [0] },
  },
};
beforeEach(async () => {
  const one = makeStep("One", [
    textBlock("Never use protamine for heparin."),
    textBlock("Good."),
    question,
  ]);
  content = await makeContent([[one, makeStep("Two")]]);
  p = projectOf(content);
  check = newCheck(
    p.id,
    Object.keys(content.steps).filter((id) => id === one.id),
  );
});
const step = () => p.written[check.lessons[0]!]!.step;
const suggest = (block: unknown, from = check) =>
  propose(
    from,
    p,
    { step: step().id, block, reason: "It is the antidote.", weight: "wrong" },
    newId(),
  );
const good = () => ({ ...step().blocks[0]!, body: "Protamine is the antidote to heparin." });

it("changes nothing until the learner says yes, and then only that block", () => {
  const made = suggest(good());
  if (!("check" in made)) throw new Error(made.problem);
  const before = step();
  expect(before.blocks[0]).toMatchObject({ body: "Never use protamine for heparin." });
  const { project, check: after } = takeFixes(
    made.check,
    p,
    made.check.fixes.map((f) => f.id),
  );
  const next = project.written[before.id]!.step;
  expect(next.blocks[0]).toMatchObject({ body: "Protamine is the antidote to heparin." });
  expect(next.blocks.slice(1)).toEqual(before.blocks.slice(1));
  expect(project.earlier[before.id]).toEqual([before]);
  expect(waitingFixes(after, project)).toEqual([]);
});

it("refuses what is not a block of this lesson, or is no valid block", () => {
  const problem = (block: unknown) => {
    const made = suggest(block);
    return "problem" in made ? made.problem : "";
  };
  expect(problem({ ...good(), id: newId() })).toContain("id");
  expect(problem({ id: good().id, type: "warning", body: "x" })).toContain("type");
  expect(problem({ ...good(), body: "<script>x</script>" })).toContain("HTML");
  expect(problem({ ...good(), body: "[x](javascript:alert)" })).toContain("https");
  expect(problem({ ...good(), body: "Fact [[claim:01ABC]]" })).toContain("claim");
  expect(problem({ ...good(), more: 1 })).not.toBe("");
  expect(problem(step().blocks[0])).toContain("same");
  const other = Object.keys(content.steps).find((id) => id !== step().id)!;
  const block = { ...content.steps[other]!.blocks[0]!, body: "New" };
  expect(
    propose(check, p, { step: other, block, reason: "x", weight: "wrong" }, newId()),
  ).toHaveProperty("problem");
});

it("keeps one proposal for a block, and forgets it when the lesson changes", () => {
  const first = suggest(good());
  if (!("check" in first)) throw new Error();
  const second = suggest({ ...good(), body: "Protamine reverses heparin." }, first.check);
  if (!("check" in second)) throw new Error();
  expect(waitingFixes(second.check, p)).toHaveLength(1);
  const changed = {
    ...p,
    written: {
      ...p.written,
      [step().id]: {
        ...p.written[step().id]!,
        step: { ...step(), blocks: [{ ...step().blocks[0]!, body: "New." } as Block] },
      },
    },
  };
  expect(waitingFixes(second.check, changed)).toEqual([]);
  const { project } = takeFixes(
    second.check,
    changed,
    second.check.fixes.map((f) => f.id),
  );
  expect(project).toEqual(changed);
});

it("knows who read a lesson, also after its proposals, but not after another change", () => {
  const made = suggest(good());
  if (!("check" in made)) throw new Error();
  expect(lessonsLeft(made.check)).toHaveLength(1);
  const looked = markLooked(made.check, p, step().id, "Claude", "One mistake.");
  expect(looked.open).toBe(false);
  expect(isStillLooked(looked, step())?.by).toBe("Claude");
  const taken = takeFixes(
    looked,
    p,
    looked.fixes.map((f) => f.id),
  );
  const next = taken.project.written[step().id]!.step;
  expect(isStillLooked(taken.check, next)?.by).toBe("Claude");
  expect(isStillLooked(taken.check, { ...next, blocks: next.blocks.slice(1) })).toBeNull();
  expect(readCheck(JSON.stringify(looked))).toEqual(looked);
  expect(readCheck("{")).toBeNull();
});

it("can be left as it was", () => {
  const made = suggest(good());
  if (!("check" in made)) throw new Error();
  const left = leaveFixes(
    made.check,
    made.check.fixes.map((f) => f.id),
  );
  expect(waitingFixes(left, p)).toEqual([]);
  expect(left.fixes[0]?.state).toBe("left");
});

it("shows only the lines that differ, with the answer of a question", () => {
  const after = structuredClone(question);
  if (after.type !== "practice" || after.exercise.kind !== "choice") throw new Error();
  after.exercise.answer.correct = [1];
  expect(changesIn({ before: question, after })).toEqual({
    gone: ["✓ Vitamin K", "✗ Protamine"],
    came: ["✗ Vitamin K", "✓ Protamine"],
  });
  const map: Block = {
    id: newId(),
    type: "visual",
    caption: "Repair",
    altText: "Two parts",
    visual: {
      type: "concept_map",
      nodes: [
        { key: "a", label: "BRCA" },
        { key: "b", label: "NER" },
      ],
      edges: [{ from: "a", to: "b", label: "works in" }],
    },
  };
  expect(linesOf(map)).toEqual(["BRCA", "NER", "BRCA → NER: works in", "Repair", "Two parts"]);
});
