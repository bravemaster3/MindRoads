import { expect, it } from "vitest";
import { compareExplanation, saidItAll } from "./compare.ts";
import type { Services } from "./run.ts";

const job = {
  prompt: "Explain a divider.",
  points: ["The ratio sets the voltage", "A load changes it"],
  text: "The voltage depends on\n the RATIO of both. More load makes no difference.",
  lesson: "x",
  language: "en",
};
const run = async (...answers: unknown[]) => runWith({}, ...answers);
const runWith = async (other: Partial<typeof job>, ...answers: unknown[]) => {
  const asked: string[] = [];
  const services: Services = {
    fetcher: { fetchPage: () => Promise.reject(new Error("offline")) },
    ask: ({ messages }) => {
      asked.push(JSON.stringify(messages));
      return Promise.resolve(answers.length > 1 ? answers.shift() : answers[0]);
    },
  };
  return { asked, found: await compareExplanation({ ...job, ...other }, services) };
};
const ratio = { number: 1, said: "yes", quote: "the voltage depends on the ratio" };
const load = { number: 2, said: "no", quote: "" };
const mistake = { quote: "More load makes no difference", why: "A load does matter." };

it("says what is there, what is missing and what is wrong", async () => {
  const { found } = await run({ points: [load, ratio], mistakes: [mistake] });
  expect(found?.points.map((p) => p.said)).toEqual(["yes", "no"]);
  expect(found?.mistakes).toEqual([mistake]);
  expect(saidItAll(found!)).toBe(false);
});

it("never says that a learner said what they did not say", async () => {
  const invented = { number: 2, said: "yes", quote: "a load pulls it down" };
  const { asked, found } = await run(
    { points: [ratio, invented], mistakes: [] },
    { points: [ratio, load], mistakes: [] },
  );
  expect(asked[1]).toContain("quote of point 2 is not in the text");
  expect(found?.points[1]?.said).toBe("no");
  expect((await run({ points: [ratio, invented], mistakes: [] })).found).toBeNull();
  expect((await run({ points: [ratio], mistakes: [] })).found).toBeNull();
});

it("knows a full explanation", async () => {
  const { found } = await run({ points: [ratio, { ...ratio, number: 2 }], mistakes: [] });
  expect(saidItAll(found!)).toBe(true);
});

it("shows the words of a learner as they wrote them, also when the model mended them", async () => {
  const { found } = await runWith(
    { text: "det blir för mycke blod där", points: ["Ökad volym"] },
    { points: [{ number: 1, said: "yes", quote: "för mycket blod" }], mistakes: [] },
  );
  expect(found?.points[0]).toMatchObject({ said: "yes", quote: "för mycke blod" });
  // A word that was left out is shown, and a whole sentence between is too much.
  const water = { points: [{ number: 1, said: "yes", quote: "det blir vatten" }], mistakes: [] };
  const say = (text: string) => runWith({ text, points: ["Lungstas"] }, water);
  expect((await say("sen blir det inte det blir sen inte vatten")).found?.points[0]?.quote).toBe(
    "det blir sen inte vatten",
  );
  expect((await say("vatten det blir vatten")).found?.points[0]?.quote).toBe("det blir vatten");
  expect((await say("sen blir det vatten")).found?.points[0]?.quote).toBe("blir det vatten");
  expect((await say("det blir trångt och hon får vatten")).found).toBeNull();
});

it("does not take key words in a row for an explanation", async () => {
  const points = ["Ökad volymbelastning av vänster förmak", "Km är halva Vmax"];
  const { found } = await runWith(
    { text: "Ökad volymbelastning, vänster förmak. Km är halva Vmax.", points },
    {
      points: [
        { number: 1, said: "yes", quote: "Ökad volymbelastning" },
        { number: 2, said: "yes", quote: "Km är halva Vmax" },
      ],
      mistakes: [],
    },
  );
  expect(found?.points.map((p) => p.said)).toEqual(["partly", "yes"]);
});
