import { newId } from "@mindroads/format";
import { describe, expect, it } from "vitest";
import { correct, correctionsIn, dropCorrection, toldTo, wrongWordsIn } from "./correct.ts";
import { newProject, plannedSteps, type Project } from "./project.ts";
import { nextJob, runJob, type Services } from "./run.ts";
import { nothingWrong, scope, solution, step } from "./samples.ts";

const planned = (): Project => {
  const steps = ["Bipolar disorder", "Vitamin K", "Flecainide"].map((title, i) => ({
    id: newId(),
    title,
    goal: `Know ${title}`,
    minutes: 10,
    search: title,
    topics: [{ id: newId(), label: `Topic ${i}`, detail: "Type 1 never has mania" }],
  }));
  const { risk: _, ...rest } = scope;
  return {
    ...newProject(
      newId(),
      { topic: "Medicine", level: "starter", depth: "quick", language: "en" },
      "m",
    ),
    scope: { ...rest, subject: "knowledge", care: false },
    stages: [{ id: newId(), title: "All", goal: "All", steps }],
    approved: true,
    withoutSources: true,
  } as unknown as Project;
};

describe("a list of corrections", () => {
  const p = planned();
  const [one, two] = plannedSteps(p).map((s) => s.id);
  it("names its lessons by number or by title, in several languages", () => {
    const list = `Corrections for the course

Lektion 1: Type 1 needs mania.
It can also have depression.
- Vitamin K: It prevents bleeding.
Leçon 1 : Type 2 never has mania.
Lesson 99: not here.`;
    expect(correctionsIn(list, p)).toEqual([
      {
        step: one,
        text: "Type 1 needs mania. It can also have depression. Type 2 never has mania.",
      },
      { step: two, text: "It prevents bleeding." },
    ]);
  });
  it("is read whole when it was copied from a file on Windows", () => {
    const list = "Lektion 1: Type 1 needs mania.\r\n\r\nLektion 2: It prevents bleeding.\r\n";
    expect(correctionsIn(list, p).map((x) => x.step)).toEqual([one, two]);
  });
  it("does not write a lesson again for what it follows already", () => {
    const written = { ...p, written: { [one!]: { step: {}, judged: true } } } as unknown as Project;
    const again = (known: object) =>
      correct({ ...written, corrections: { [one!]: [{ text: "A", ...known }] } }, [
        { step: one!, text: "A" },
      ]).wishes;
    expect(again({ planned: true })).toEqual({});
    expect(Object.keys(again({ planned: true, doubt: "It still says B" }))).toEqual([one]);
  });
  it("is not what an ordinary wish looks like", () => {
    for (const wish of ["Use 3 examples", "1. Shorter\n2. More pictures", "Please note: be brief"])
      expect(correctionsIn(wish, p)).toEqual([]);
  });
  it("sends only the written lessons back, and is kept for the others", () => {
    const written = { ...p, written: { [one!]: { step: {}, judged: true } } } as unknown as Project;
    const next = correct(written, [
      { step: one!, text: "A" },
      { step: two!, text: "B" },
      { step: newId(), text: "C" },
    ]);
    expect(Object.keys(next.wishes)).toEqual([one]);
    expect(next.corrections).toEqual({ [one!]: [{ text: "A" }], [two!]: [{ text: "B" }] });
    expect(dropCorrection(next, one!).corrections).toEqual({ [two!]: [{ text: "B" }] });
  });
});

it("a lesson is written with its correction, read again, and says what stays wrong", async () => {
  const base = planned();
  const [id] = plannedSteps(base).map((s) => s.id);
  const start = correct(base, [{ step: id!, text: "Type 1 needs mania." }]);
  const asked: string[] = [];
  const services = {
    fetcher: { fetchPage: () => Promise.reject(new Error("offline")) },
    ask: ({ messages, schema }: Parameters<Services["ask"]>[0]) => {
      const keys = Object.keys((schema as { properties: object }).properties);
      const said = messages.map((m) => m.content).join("\n");
      asked.push(`${keys.join()} ${said}`);
      if (keys.join() === "topics")
        return Promise.resolve({ topics: [{ label: "Topic 0", detail: "Type 1 has mania" }] });
      if (said.includes("gave corrections for a lesson"))
        return Promise.resolve({
          n1: { quote: "never mania", why: "It needs one.", verdict: "contradicts" },
        });
      if ("explanation" in (schema as { properties: object }).properties)
        return Promise.resolve(step);
      if (said.includes("same")) return Promise.resolve({ same: "yes" });
      return Promise.resolve(
        "asksFor" in (schema as { properties: object }).properties ? solution : nothingWrong,
      );
    },
  } as unknown as Services;
  const next = await runJob(start, nextJob(start)!, services);
  expect(next.failed).toEqual({});
  const lessons = asked.filter((x) => x.includes("These corrections are right"));
  expect(lessons).toHaveLength(2);
  // The plan no longer says the opposite, and the second try knows what was wrong.
  expect(lessons[0]).toContain("Type 1 has mania");
  expect(lessons[1]).toContain("never mania");
  expect(plannedSteps(next)[0]!.topics[0]!.detail).toBe("Type 1 has mania");
  expect(next.corrections![id!]).toEqual([
    {
      text: "Type 1 needs mania.",
      planned: true,
      doubt: 'The lesson says: "never mania" It needs one.',
    },
  ]);
});

describe("a word that a correction calls wrong", () => {
  const list = [
    "Ordet är talträngdhet, inte talmighet. Det hör till mani.",
    "Ordet förkalkningsmotstånd finns inte och ska inte stå i lektionen.",
    "The word is “pressure”, not “presure”.",
  ];
  it("is never told to the model", () => {
    expect(toldTo(list)).toEqual([
      "Ordet är talträngdhet. Det hör till mani.",
      "The word is “pressure”.",
    ]);
  });
  it("is found by code, also with an ending", () => {
    expect(wrongWordsIn("Tecken: Talmigheten ökar, presure", list)).toEqual([
      "talmighet",
      "presure",
    ]);
    expect(wrongWordsIn("Talträngdhet and pressure", list)).toEqual([]);
  });
  it("does not take a fact with a no in it for a word", () => {
    const facts = ["Protamin är motgift mot heparin, inte mot warfarin.", "Type 2 is not type 1."];
    expect(toldTo(facts)).toEqual(facts);
    expect(wrongWordsIn("mot warfarin", facts)).toEqual([]);
  });
});
