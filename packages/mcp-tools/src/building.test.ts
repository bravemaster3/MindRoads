import {
  contentOf,
  handOver,
  isWithAssistant,
  newForAssistant,
  nextJob,
  plannedSteps,
  textMaterial,
  type Project,
} from "@mindroads/engine";
import { contentProblems, newId } from "@mindroads/format";
import type { PageFetcher } from "@mindroads/host";
import { beforeEach, expect, it } from "vitest";
import { drawing, plan, scope, step } from "../../engine/src/samples.ts";
import { answerTo, createLearnerServer, type Desk } from "./checking.ts";

const sentence = "A divider lowers the voltage in proportion to its two resistors.";
const fetcher: PageFetcher = {
  fetchPage: (url) =>
    url.includes("example.org")
      ? Promise.resolve({
          url,
          contentType: "text/html",
          fetchedAt: "2026-01-01T00:00:00.000Z",
          body: `<html><head><title>Divider</title></head><body><article><p>${sentence} ${"More words about dividers here. ".repeat(30)}</p></article></body></html>`,
        })
      : Promise.reject(new Error("status 404")),
};
let p: Project;
const desk: Desk = {
  requests: () => [],
  sortings: () => [],
  sort: () => Promise.resolve({ problems: [], left: 0 }),
  propose: () => Promise.resolve(null),
  looked: () => Promise.resolve(),
  builds: () => (isWithAssistant(p) ? [p] : []),
  change: (_, act) => {
    p = act(p);
    return Promise.resolve();
  },
  fetcher,
};
const call = async (name: string, args: object = {}) => {
  const params = { name, arguments: { request: p.id, ...args } };
  const line = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params });
  const { result } = JSON.parse((await answerTo(() => createLearnerServer(desk), line))!) as {
    result: { content: { text: string }[]; isError?: boolean };
  };
  return { text: result.content[0]!.text, failed: result.isError === true };
};
const { queries: _, ...about } = scope;
const whole = {
  ...about,
  stages: [
    { title: "First light", goal: "Light a lamp", steps: [{ ...plan(1).steps[0]!, needs: [] }] },
    { title: "Read it", goal: "Read a sensor", steps: [{ ...plan(2).steps[0]!, needs: [1] }] },
  ],
};
const { pictures: __, ...content } = step;
const picture = {
  card: 0,
  type: "formula",
  ...drawing,
  caption: "Watch the ratio of the two.",
};
const accept = () => (p = { ...p, approved: true });

beforeEach(() => {
  p = newForAssistant(
    newId(),
    { topic: "Voltage dividers", level: "starter", depth: "quick", language: "en" },
    "gemma.gguf",
    [textMaterial("Course plan: teach the divider first.")],
  );
});

it("leaves the model of this computer out until the learner hands it over", () => {
  expect(nextJob(p)).toBeNull();
  expect(nextJob(handOver(p))).not.toBeNull();
  expect(handOver(p).assistant).toBeUndefined();
});

it("plans, waits for the learner, and writes with quotes that code has found", async () => {
  expect((await call("list_requests")).text).toContain('"kind":"build"');
  expect((await call("get_building_guide")).text).toContain("How to plan");
  const asked = JSON.parse((await call("read_request")).text) as { texts: { id: string }[] };
  expect((await call("read_material", { id: asked.texts[0]!.id })).text).toContain("divider first");

  expect((await call("save_plan", { plan: whole, writtenBy: "Claude" })).failed).toBe(false);
  expect(p.approved).toBe(false);
  const early = { lesson: 1, sourceIds: [], content, drawings: [picture] };
  expect((await call("save_lesson", early)).text).toContain("not accepted");
  accept();
  const [first, second] = plannedSteps(p);
  expect(second!.needs).toEqual([first!.id]);
  expect((await call("get_building_guide")).text).toContain("How this form differs");
  expect((await call("get_drawing_guide", { type: "formula" })).text).toContain('"tex"');
  expect((await call("get_drawing_guide", { type: "keyboard" })).failed).toBe(true);

  const page = JSON.parse((await call("add_source", { url: "https://example.org/a" })).text) as {
    sourceId: string;
  };
  expect((await call("add_source", { url: "https://other.net/a" })).failed).toBe(true);
  const sent = { lesson: 1, sourceIds: [page.sourceId], content, drawings: [picture], sure: true };
  const invented = structuredClone(content);
  invented.explanation[0]!.facts[0]!.quote = "dividers always double the voltage of a lamp";
  const refused = await call("save_lesson", { ...sent, content: invented });
  expect(refused.text).toContain("is not in passage 1");
  expect(p.written).toEqual({});
  expect((await call("save_lesson", { ...sent, drawings: [] })).text).toContain("no drawing");

  const saved = JSON.parse((await call("save_lesson", sent)).text) as {
    factsToJudge: { id: string; around: string }[];
  };
  expect(saved.factsToJudge[0]!.around).toContain(sentence);
  expect(p.written[first!.id]!.step.claims[0]!.status).toBe("partly_supported");
  await call("judge_facts", {
    lesson: 1,
    verdicts: [{ fact: saved.factsToJudge[0]!.id, verdict: "supports" }],
  });
  expect(p.written[first!.id]!.step.claims[0]!.status).toBe("supported");
  // A finished lesson is not written over.
  expect((await call("save_lesson", sent)).failed).toBe(true);

  const made = (await contentOf(p, "0"))!;
  expect(await contentProblems(made)).toEqual([]);
  expect(made.roadmap.madeWith).toMatchObject({ model: "Claude", provider: "assistant" });
  // A change that the learner asks for does not wait for the other lessons.
  expect(nextJob(p)).toBeNull();
  const changed = { ...p, wishes: { [first!.id]: { text: "Make it simpler" } } };
  expect(nextJob(changed)).toEqual({ kind: "improve", step: first!.id });
  // The model of this computer can do the rest.
  const handed = handOver(p);
  expect(nextJob(handed)?.kind).toBe("digest");
  expect(nextJob({ ...handed, materials: [] })).toEqual({ kind: "write", step: second!.id });
  expect((await contentOf(handed, "0"))!.roadmap.madeWith.model).toBe("Claude, gemma.gguf");
  p = handed;
  expect((await call("read_request")).failed).toBe(true);
});

it("says once what only seems weak, and lets the writer stand by it", async () => {
  await call("save_plan", { plan: whole, writtenBy: "Claude" });
  accept();
  const page = JSON.parse((await call("add_source", { url: "https://example.org/a" })).text) as {
    sourceId: string;
  };
  const bare = {
    ...content,
    explanation: content.explanation.map((x) => ({ ...x, facts: [] })),
    readMore: [],
  };
  const sent = { lesson: 1, sourceIds: [page.sourceId], content: bare, drawings: [picture] };
  expect((await call("save_lesson", sent)).text).toMatch(/no facts.*5 questions.*sure: true/);
  expect((await call("save_lesson", { ...sent, sure: true })).failed).toBe(false);
});

it("refuses a plan that goes in circles, and a topic that hurts people", async () => {
  const circle = structuredClone(whole);
  circle.stages[0]!.steps[0]!.needs = [2] as never;
  expect((await call("save_plan", { plan: circle, writtenBy: "Claude" })).failed).toBe(true);
  expect(p.stages).toBeNull();
  await call("save_plan", { plan: { ...whole, risk: "refuse" }, writtenBy: "Claude" });
  expect(p.trouble?.kind).toBe("refused");
  expect(p.stages).toBeNull();
});
