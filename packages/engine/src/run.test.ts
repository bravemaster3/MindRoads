import { contentProblems } from "@mindroads/format";
import type { PageFetcher } from "@mindroads/host";
import { describe, expect, it } from "vitest";
import {
  addResource,
  draftReady,
  dropWish,
  goBackTo,
  keepDraft,
  planAgain,
  planBefore,
  rebase,
  wishFor,
} from "./improve.ts";
import { newProject, plannedSteps, withoutStep, type Project } from "./project.ts";
import { drawing, plan, scope, stages, step } from "./samples.ts";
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
        ? JSON.stringify({ query: { pages: [{ title: "Voltage divider", index: 1 }] } })
        : page,
    }),
};

type Answers = Partial<
  Record<"scope" | "step" | "verdict" | "option" | "order" | "missing" | "drawing", unknown>
>;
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
          verdicts: [
            { number: 1, missing: answers.missing ?? "", verdict: answers.verdict ?? "supports" },
          ],
        });
      if (keys.includes("snippets"))
        return say("review", {
          snippets: [
            {
              number: 1,
              names: "print",
              wrong: "It must say 2.",
              code: "```python\nprint(2)\n```",
            },
            { number: 2, names: "print", wrong: "", code: "print(3)" },
          ],
        });
      if (keys.includes("answers"))
        return say("answers", {
          answers: [
            {
              number: 1,
              reasoning: "Equal ones.",
              option: answers.option ?? 1,
              order: answers.order ?? [],
            },
          ],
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

describe("improving", () => {
  const ready = async () => {
    const p = await finish(start(), model().services);
    return { p, id: plannedSteps(p)[1]!.id };
  };
  it("makes a new version, and the old one stays until the learner chooses", async () => {
    const { p, id } = await ready();
    const video = {
      url: "https://example.org/v",
      title: "V",
      kind: "other" as const,
      accessed: p.created,
    };
    const asked = wishFor(addResource(p, id, video), id, "Simpler, please");
    expect(isFinished(asked)).toBe(true);
    const text = {
      ...step,
      explanation: step.explanation.map((x) => ({ ...x, heading: "Simple" })),
    };
    const done = await finish(asked, model({ step: text }).services);
    expect(JSON.stringify(done.written[id])).not.toContain("Simple");
    const next = draftReady(done, id)!;
    expect(JSON.stringify(next)).toContain("Simple");
    // What the learner added is still there.
    expect(next.blocks.filter((b) => b.type === "resource")).toHaveLength(2);

    const kept = keepDraft(done, id);
    expect(kept.written[id]!.step).toBe(next);
    expect(kept.wishes).toEqual({});
    const back = goBackTo(kept, id, 0);
    expect(back.written[id]!.step).toEqual(asked.written[id]!.step);
    expect(back.earlier[id]).toEqual([next]);
    expect(dropWish(done, id).written[id]).toEqual(asked.written[id]);
    expect(await contentOf(kept, "test")).not.toBeNull();
  });
  it("says why a change did not work, and keeps the step", async () => {
    const { p, id } = await ready();
    const done = await finish(wishFor(p, id, "Shorter"), model({ step: { title: "no" } }).services);
    expect(done.wishes[id]!.failed).toBeTruthy();
    expect(done.written[id]).toEqual(p.written[id]);
  });
  it("plans again with the wish, and can take the old plan back", async () => {
    const { services } = model();
    let p = start();
    for (let job = nextJob(p); job; job = nextJob(p)) p = await runJob(p, job, services);
    const old = p.stages;
    let again = planAgain(p, "Add soldering");
    expect(nextJob(again)).toEqual({ kind: "stages" });
    for (let job = nextJob(again); job; job = nextJob(again))
      again = await runJob(again, job, services);
    expect(again.stages).not.toEqual(old);
    expect(planBefore(again).stages).toBe(old);
  });
  it("keeps what the learner did while a job was running", async () => {
    const { p, id } = await ready();
    const other = plannedSteps(p)[0]!.id;
    const result = { ...p, searched: ["x"], failed: { [other]: "no" } };
    const latest = { ...wishFor(p, id, "More examples"), first: id };
    expect(rebase(p, latest, result)).toEqual({
      ...latest,
      searched: ["x"],
      failed: { [other]: "no" },
    });
  });
});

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
  it("removes a wrong order, and keeps a right one", async () => {
    const order = {
      kind: "order",
      prompt: "What comes first?",
      explanation: "Measure, then round, then store.",
      items: ["Measure", "Round", "Store"],
      hints: ["What do you need first?", "Rounding needs a value."],
    };
    const answers = { step: { ...step, practice: [order] }, option: 0 };
    // The items are shown as Round, Measure, Store.
    const right = await finish(start(), model({ ...answers, order: [2, 1, 3] }).services);
    expect(blocksOf(right)).toContain("practice");
    const wrong = await finish(start(), model({ ...answers, order: [1, 2, 3] }).services);
    expect(blocksOf(wrong)).not.toContain("practice");
  });
  it("does not call a fact supported while something is missing", async () => {
    const p = await finish(start(), model({ missing: "the size of the change" }).services);
    expect(Object.values(p.written)[0]!.step.claims[0]!.status).toBe("partly_supported");
  });
  it("refuses a program that would draw the picture", async () => {
    const code = { type: "code", language: "python", source: "import matplotlib.pyplot as plt" };
    const p = await finish(
      start(),
      model({
        step: { ...step, drawing: { type: "code", shows: "The divider" } },
        drawing: { ...drawing, visual: code },
      }).services,
    );
    expect(blocksOf(p)).not.toContain("visual");
  });
  it("draws music that can be played, and refuses notes without a key", async () => {
    const withMusic = (abc: string) =>
      model({
        step: { ...step, drawing: { type: "music", shows: "The scale" } },
        drawing: { ...drawing, visual: { type: "music", abc } },
      }).services;
    const good = await finish(start(), withMusic("X:1\nM:4/4\nL:1/4\nQ:1/4=90\nK:C\nC D E F |]"));
    expect(blocksOf(good)).toContain("visual");
    expect(blocksOf(await finish(start(), withMusic("C D E F")))).not.toContain("visual");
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
  it("loses nothing when the model goes away in the middle", async () => {
    const { services } = model();
    const p = { ...(await finish(start(), services)), written: {} };
    const gone = { ...services, ask: () => Promise.reject(new Error("connection closed")) };
    await expect(runJob(p, nextJob(p)!, gone)).rejects.toThrow("connection closed");
    expect(p.failed).toEqual({});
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

it("a lesson about programming keeps each snippet next to its words", async () => {
  const snippet = { language: "python", code: "print(1)", shows: "One line." };
  const { services } = model({
    scope: { ...scope, subject: "programming" },
    step: {
      ...step,
      explanation: step.explanation.map((x) => ({ ...x, snippet })),
      drawing: { type: "code", shows: "The program" },
    },
  });
  const p = await finish(start(), services);
  const { blocks } = Object.values(p.written)[0]!.step;
  const code = blocks.filter((b) => b.type === "visual" && b.visual.type === "code");
  expect(code).toHaveLength(step.explanation.length);
  // The second look mends what is wrong and leaves the rest alone.
  expect(
    code.map((b) => b.type === "visual" && b.visual.type === "code" && b.visual.source),
  ).toEqual(["print(2)", "print(1)"]);
  for (const b of code) expect(blocks[blocks.indexOf(b) - 1]!.type).toBe("text");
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
