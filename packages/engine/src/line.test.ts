import { newId } from "@mindroads/format";
import { expect, it } from "vitest";
import { askForSteps, wishFor, wishForAll } from "./improve.ts";
import { questionsOf, upcoming } from "./line.ts";
import { newProject, type Project, type Written } from "./project.ts";

const request = { topic: "Maps", level: "starter", depth: "quick", language: "en" } as const;
const scope = {
  title: "Maps",
  summary: "",
  subject: "knowledge",
  field: "",
  care: false,
  outcomes: [],
  assumedKnowledge: [],
  queries: [],
} as const;
const lesson = (id: string): Written => ({
  step: { id, title: id, goal: "", minutes: 5, blocks: [], claims: [] },
  drawing: null,
  judged: true,
});
/** Ids begin with the time, so the first one made is the first in line. */
let made = 0;
const project = (names: string[], written: string[]): Project => {
  made += 1;
  return {
    ...newProject(`${made}${newId().slice(1)}`, request, "m"),
    scope: { ...scope, outcomes: [], assumedKnowledge: [], queries: [] },
    approved: true,
    stages: [
      {
        id: newId(),
        title: "S",
        goal: "",
        steps: names.map((id) => ({
          id,
          title: id,
          goal: "",
          minutes: 5,
          needs: [],
          topics: [],
          search: "",
        })),
      },
    ],
    written: Object.fromEntries(written.map((id) => [id, lesson(id)])),
  };
};
const idle = { running: null, ahead: null, job: null };
const said = (...args: Parameters<typeof upcoming>) =>
  upcoming(...args).map((x) => `${x.kind} ${x.step ?? ""}`.trim());

it("lists lessons in their order, and a wish of the learner before them", () => {
  const first = project(["a", "b", "c"], ["a"]);
  const second = wishFor(project(["x", "y"], ["x", "y"]), "y", "Simpler");
  expect(said([second, first], idle)).toEqual(["improve y", "write b", "write c"]);
});

it("finishes what it is doing, and then goes to the roadmap that was put first", () => {
  const [one, two] = [project(["a", "b"], []), project(["x", "y"], [])];
  const now = { running: one.id, ahead: two.id, job: { kind: "write", step: "a" } } as const;
  expect(said([one, two], now)).toEqual(["write a", "write x", "write y", "write b"]);
});

it("counts a lesson that is written but not checked as one thing, and wishes for all as many", () => {
  const half = project(["a", "b"], ["a"]);
  half.written["a"]!.judged = false;
  expect(said([half], idle)).toEqual(["write a", "write b"]);
  const all = wishForAll(project(["a", "b"], ["a", "b"]), "Use Python");
  expect(upcoming([all], idle)).toEqual(
    ["a", "b"].map((step) => ({ roadmap: all.id, kind: "improve", step, auto: true })),
  );
});

it("says what waits for the learner", () => {
  const paused = { ...project(["a"], []), paused: true };
  expect(upcoming([paused], idle)).toEqual([]);
  expect(questionsOf(paused)).toEqual([{ roadmap: paused.id, kind: "paused" }]);
  const plan = { ...project(["a"], []), approved: false };
  expect(questionsOf(plan)).toEqual([{ roadmap: plan.id, kind: "plan" }]);
  const done = project(["a"], ["a"]);
  expect(questionsOf(done)).toEqual([]);
  expect(
    questionsOf({ ...done, drafts: { a: lesson("a") }, wishes: { a: { text: "x" } } }),
  ).toEqual([{ roadmap: done.id, kind: "version", step: "a" }]);
  expect(said([askForSteps(done, "More")], idle)).toEqual(["extend"]);
});
