import { expect, it } from "vitest";
import { makeContent, makeStep, textBlock } from "../../format/src/testing.ts";
import type { PaperQuestion } from "./paper.ts";
import { plannedSteps, projectOf } from "./project.ts";
import {
  codeOf,
  newSorting,
  questionsLeft,
  questionsOfLesson,
  readSorting,
  sortInto,
  sortWithModel,
} from "./sorting.ts";

const ask = (at: number, text: string): PaperQuestion => ({
  at,
  text,
  options: ["Yes", "No"],
  right: [0],
  picture: false,
  opens: at,
});
const questions = [ask(0, "One?"), ask(1, "Two?"), ask(9, "One?"), ask(3, "Three?")];
const made = async () =>
  projectOf(await makeContent([[makeStep("A", [textBlock("a")]), makeStep("B")]]));

it("gives different questions different codes", () => {
  const codes = Array.from({ length: 20_000 }, (_, i) => codeOf(ask(i, `Question ${i}?`)));
  expect(new Set(codes).size).toBe(codes.length);
  expect(codeOf(questions[0]!)).toBe(codeOf(questions[2]!));
});

it("sorts a repeated question once, and shows the best ones first", async () => {
  const p = await made();
  const [a, b] = plannedSteps(p).map((s) => s.id);
  const start = newSorting(p.id, "model");
  expect(questionsLeft(start, p, questions).size).toBe(3);
  const code = (i: number) => codeOf(questions[i]!);
  const half = sortInto(start, p, questions, [{ question: code(0), lessons: [2, 1] }], "X");
  expect(half.sorting.open).toBe(true);
  const { sorting } = sortInto(
    half.sorting,
    p,
    questions,
    [
      { question: code(1), lessons: [1, 1] },
      { question: code(3), lessons: [] },
    ],
    "X",
  );
  expect(sorting.open).toBe(false);
  expect(questionsOfLesson(sorting, a!, questions).map((q) => q.text)).toEqual(["Two?", "One?"]);
  expect(questionsOfLesson(sorting, b!, questions).map((q) => q.at)).toEqual([0]);
  // A lesson that is gone frees its questions. One that fits nowhere stays sorted.
  const gone = {
    ...sorting,
    homes: { ...sorting.homes, [code(1)]: { lessons: ["01MAY5DN8DMCE8X291P8YPX48R"] } },
  };
  expect([...questionsLeft(gone, p, questions).values()].map((q) => q.text)).toEqual(["Two?"]);
});

it("lets a model on this computer name the lesson, and nothing more", async () => {
  const p = await made();
  let seen = "";
  const answer = { question1: { needs: "x", lesson: 2 }, question2: { needs: "y", lesson: 0 } };
  const homes = await sortWithModel(p, questions.slice(0, 2), {
    ask: ({ messages }) => {
      seen = messages.map((m) => m.content).join("\n");
      return Promise.resolve(answer);
    },
  });
  expect(seen).toContain("1. A");
  expect(seen).toContain("The right answer: Yes");
  expect(homes).toEqual([
    { question: codeOf(questions[0]!), lessons: [2] },
    { question: codeOf(questions[1]!), lessons: [] },
  ]);
});

it("reads what an assistant sorted before a model here could", () => {
  const { with: _, ...old } = newSorting("01MAY5DN8DMCE8X291P8YPX48R", "assistant");
  expect(readSorting(JSON.stringify(old))?.with).toBe("assistant");
});
