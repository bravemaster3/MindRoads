import { contentProblems } from "@mindroads/format";
import type { PageFetcher } from "@mindroads/host";
import { describe, expect, it } from "vitest";
import { newProject, plannedSteps, withoutStep, type Project } from "./project.ts";
import { contentOf, isFinished, nextJob, runJob, tryAgain, type Services } from "./run.ts";

const sentence = "A divider lowers the voltage in proportion to its two resistors.";
const page = `<html><head><title>Divider</title></head><body><article><p>${sentence} ${"More words about the voltage divider and resistors here. ".repeat(30)}</p></article></body></html>`;
const fetcher: PageFetcher = {
  fetchPage: (url) =>
    Promise.resolve({
      url,
      contentType: "text/html",
      fetchedAt: "2026-01-01T00:00:00.000Z",
      body: url.includes("/w/api.php")
        ? JSON.stringify({ query: { search: [{ title: "Voltage divider" }] } })
        : page,
    }),
};

const scope = {
  risk: "none",
  subject: "maths_science",
  title: "Measure the world",
  summary: "Build circuits that notice light and heat.",
  outcomes: ["Read a sensor", "Choose a resistor", "Find a fault"],
  assumedKnowledge: [],
  queries: ["Voltage divider", "Resistor divider", "Voltage", "Resistors"],
};
const stages = {
  stages: [
    { title: "First light", goal: "Light a lamp" },
    { title: "Read it", goal: "Read a sensor" },
  ],
};
const plan = (first: number) => ({
  steps: [0, 1].map((i) => ({
    title: `Step number ${first + i}`,
    goal: "Choose two resistors.",
    minutes: 20,
    // 60 does not exist and must be ignored.
    needs: first + i === 1 ? [] : [first + i - 1, 60],
    topics: [
      { label: "Ratio", detail: "Two resistors share the voltage." },
      { label: "Load", detail: "What you connect changes the result." },
    ],
    search: "Voltage divider",
  })),
});
const step = {
  title: "Dividers",
  warning: "",
  predict: { question: "What happens to the voltage?", reveal: "It is shared by the two." },
  explanation: [
    {
      text: "A divider lowers the voltage, in proportion to its two resistors.",
      facts: [
        {
          text: "A divider lowers the voltage in proportion to its resistors",
          passage: 1,
          quote: "lowers the voltage in proportion to its two resistors",
        },
      ],
    },
    { text: "People often forget what is connected behind the divider.", facts: [] },
  ],
  example: { problem: "Halve 10 V.", parts: ["Take two equal resistors.", "Measure 5 V."] },
  practice: [
    {
      kind: "choice",
      prompt: "Which pair halves the voltage?",
      options: ["1k and 1k", "1k and 3k", "1k and 9k"],
      explanation: "Equal resistors share equally.",
      correctOption: 1,
      hints: ["What is the ratio?", "Compare the two."],
    },
  ],
  explainBack: { prompt: "Explain a divider.", mustMention: ["ratio", "resistors"] },
  drawing: { type: "formula", shows: "The divider formula" },
};
const drawing = {
  visual: { type: "formula", tex: "V_2 = V \\frac{R_2}{R_1 + R_2}" },
  caption: "Watch the ratio.",
  altText: "The formula of a voltage divider.",
};

type Answers = Partial<Record<"scope" | "step" | "verdict" | "option" | "drawing", unknown>>;
/** Recognises each request by the shape it asks for. */
const model = (answers: Answers = {}) => {
  let planned = 1;
  const asked: string[] = [];
  const services: Services = {
    fetcher,
    ask: ({ schema }) => {
      const keys = Object.keys((schema as { properties: object }).properties);
      const say = (name: string, value: unknown) => {
        asked.push(name);
        return Promise.resolve(value);
      };
      if (keys.includes("risk")) return say("scope", answers.scope ?? scope);
      if (keys.includes("stages")) return say("stages", stages);
      if (keys.includes("steps")) {
        const value = plan(planned);
        planned += 2;
        return say("steps", value);
      }
      if (keys.includes("explanation")) return say("step", answers.step ?? step);
      if (keys.includes("verdicts"))
        return say("verdicts", {
          verdicts: [{ number: 1, verdict: answers.verdict ?? "supports" }],
        });
      if (keys.includes("answers"))
        return say("answers", {
          answers: [{ number: 1, reasoning: "Equal ones.", option: answers.option ?? 1 }],
        });
      return say("drawing", answers.drawing ?? drawing);
    },
  };
  return { services, asked };
};

const start = () =>
  newProject(
    "01JABCDEFGHJKMNPQRSTVWXYZ0",
    { topic: "Sensors", level: "starter", depth: "quick", language: "en" },
    "fake",
    "2026-01-01T00:00:00.000Z",
  );
/** Saves and loads after every job, like closing the app each time. */
const finish = async (from: Project, services: Services) => {
  let p = from;
  for (let i = 0; i < 60; i += 1) {
    const job = nextJob(p);
    if (!job) {
      if (p.trouble || p.approved || !p.stages?.every((s) => s.steps)) return p;
      p = { ...p, approved: true };
      continue;
    }
    p = JSON.parse(JSON.stringify(await runJob(p, job, services))) as Project;
  }
  throw new Error("the chain does not end");
};
const blocksOf = (p: Project) => Object.values(p.written)[0]!.step.blocks.map((b) => b.type);

describe("the chain of jobs", () => {
  it("makes a valid roadmap, even when the app closes after every job", async () => {
    const { services, asked } = model();
    const p = await finish(start(), services);
    expect(isFinished(p)).toBe(true);
    const steps = plannedSteps(p);
    expect(steps).toHaveLength(4);
    expect(steps[1]!.needs).toEqual([steps[0]!.id]);
    expect(blocksOf(p)).toContain("visual");
    expect(blocksOf(p)).toContain("practice");
    // Nothing was asked twice.
    expect(asked.filter((a) => a === "step")).toHaveLength(4);
    const content = await contentOf(p, "test");
    expect(content && (await contentProblems(content))).toEqual([]);
    expect(Object.values(p.written)[0]!.step.claims[0]!.status).toBe("supported");
  });
  it("waits for the learner before it writes", async () => {
    const { services, asked } = model();
    let p = start();
    for (let job = nextJob(p); job; job = nextJob(p)) p = await runJob(p, job, services);
    expect(plannedSteps(p)).toHaveLength(4);
    expect(asked).not.toContain("step");
  });
  it("writes the chosen step first", async () => {
    const { services } = model();
    let p = start();
    for (let job = nextJob(p); job; job = nextJob(p)) p = await runJob(p, job, services);
    const third = plannedSteps(p)[2]!.id;
    expect(nextJob({ ...p, approved: true, first: third })).toEqual({ kind: "write", step: third });
  });
  it("takes back a fact whose source does not support it", async () => {
    const p = await finish(start(), model({ verdict: "does_not_support" }).services);
    expect(Object.values(p.written)[0]!.step.claims[0]).toMatchObject({
      status: "unsourced",
      evidence: [],
    });
  });
  it("removes a question when a second look finds another answer", async () => {
    const p = await finish(start(), model({ option: 2 }).services);
    expect(blocksOf(p)).not.toContain("practice");
  });
  it("keeps the step when the drawing fails", async () => {
    const p = await finish(start(), model({ drawing: { visual: { type: "plot" } } }).services);
    expect(isFinished(p)).toBe(true);
    expect(blocksOf(p)).not.toContain("visual");
  });
  it("sets a step aside after three bad answers, and can try again", async () => {
    const { services, asked } = model({ step: { title: "no" } });
    const p = await finish(start(), services);
    expect(Object.keys(p.failed)).toHaveLength(4);
    expect(asked.filter((a) => a === "step")).toHaveLength(12);
    expect(nextJob(p)).toBeNull();
    expect(await contentOf(p, "test")).toBeNull();
    expect((await finish(tryAgain(p), model().services)).failed).toEqual({});
  });
  it("stops at a topic it must refuse", async () => {
    const p = await finish(start(), model({ scope: { ...scope, risk: "refuse" } }).services);
    expect(p.trouble?.kind).toBe("refused");
    expect(p.scope).toBeNull();
  });
  it("says so when nothing can be looked up, and goes on only when told", async () => {
    const { services } = model();
    const offline = { ...services, fetcher: { fetchPage: () => Promise.reject(new Error("no")) } };
    const p = await finish(start(), offline);
    expect(p.trouble?.kind).toBe("offline");
    expect(p.stages).toBeNull();
    const without = await finish({ ...tryAgain(p), withoutSources: true }, offline);
    expect(isFinished(without)).toBe(true);
    const claims = Object.values(without.written).flatMap((w) => w.step.claims);
    expect(claims.every((c) => c.status === "unsourced")).toBe(true);
  });
});

it("a removed step hands its needs to the next one", async () => {
  const { services } = model();
  let p = start();
  for (let job = nextJob(p); job; job = nextJob(p)) p = await runJob(p, job, services);
  const [a, b, c] = plannedSteps(p);
  const less = withoutStep(p, b!.id);
  expect(plannedSteps(less).map((s) => s.id)).not.toContain(b!.id);
  expect(plannedSteps(less).find((s) => s.id === c!.id)!.needs).toEqual([a!.id]);
});
