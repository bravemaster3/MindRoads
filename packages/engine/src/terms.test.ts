import { Step } from "@mindroads/format";
import { UnusableAnswerError } from "@mindroads/host";
import { expect, it } from "vitest";
import type { Services } from "./run.ts";
import { findTerms, hasTerms, knownTerms, newTerms, type Terms } from "./terms.ts";

const id = (n: number) => `01JABCDEFGHJKMNPQRSTVWXY${String(n).padStart(2, "0")}`;
const lesson = (body: string): Step =>
  Step.parse({
    id: id(0),
    title: "Huvudvärk",
    goal: "Skilj två former",
    minutes: 5,
    blocks: [
      { id: id(1), type: "text", body },
      {
        id: id(2),
        type: "practice",
        exercise: {
          kind: "short_answer",
          prompt: "Vad är sinusit?",
          hints: ["a", "b"],
          explanation: "c",
          data: { maxWords: 1 },
          answer: { accepted: ["x"] },
        },
      },
    ],
    claims: [],
  });
const step = lesson("Migrän är pulserande. Gabapentin hjälper vid neuropati.");
const run = async (answers: unknown[], known: [string, string][] = []) => {
  const asked: string[] = [];
  const services: Services = {
    fetcher: { fetchPage: () => Promise.reject(new Error("offline")) },
    ask: ({ messages }) => {
      asked.push(JSON.stringify(messages));
      const next = answers.shift();
      return next ? Promise.resolve(next) : Promise.reject(new UnusableAnswerError("cut off"));
    },
  };
  const found = await findTerms({ step, from: "sv", to: "fr", about: "x", known }, services);
  return { asked, found };
};

it("keeps only terms of the lesson, with one plain word for each", async () => {
  const { asked, found } = await run([
    {
      terms: [
        { term: "Migrän", word: "migraine" },
        { term: "sinusit", word: "sinusite" },
        { term: "Gabapentin", word: "gabapentin" },
        { term: "neuropati", word: "neuropathie (atteinte des nerfs)" },
      ],
    },
    { terms: [{ term: "neuropati", word: "neuropathie" }] },
  ]);
  expect(asked).toHaveLength(2);
  expect(asked[0]).not.toContain("sinusit");
  expect(found).toMatchObject({
    terms: [
      ["Migrän", "migraine"],
      ["neuropati", "neuropathie"],
    ],
    failed: false,
  });
});
it("uses the word of the other lessons", async () => {
  const known: [string, string][] = [
    ["migrän", "migraine"],
    ["stroke", "AVC"],
  ];
  const { found } = await run([{ terms: [{ term: "Migrän", word: "mal de tête" }] }], known);
  expect(found.terms).toEqual([["migrän", "migraine"]]);
});
it("says so when the model did not manage, and knows a lesson that changed", async () => {
  const { found } = await run([]);
  expect(found).toMatchObject({ terms: [], failed: true });
  const book: Terms = {
    ...newTerms(id(8), "sv", "fr"),
    steps: { [step.id]: { ...found, terms: [["a", "b"]], model: "m" } },
  };
  expect(hasTerms(book, step)).toBe(true);
  expect(hasTerms(book, lesson("Något annat"))).toBe(false);
  expect(knownTerms(book, step.id)).toEqual([]);
  expect(knownTerms(book, id(7))).toEqual([["a", "b"]]);
});
