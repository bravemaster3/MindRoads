import { projectOf } from "./project.ts";
import { contentProblems, drawable } from "@mindroads/format";
import type { PageFetcher } from "@mindroads/host";
import { describe, expect, it } from "vitest";
import {
  acceptAddition,
  addResource,
  askForSteps,
  dropAddition,
  withoutProposed,
  draftReady,
  dropWish,
  goBackTo,
  keepDraft,
  planAgain,
  planBefore,
  rebase,
  rewriteAll,
  worthRewriting,
  wishFor,
  codeLanguages,
  wishForAll,
  dropRule,
  rewriteFailed,
  rewritesOf,
  stopRewriting,
  checkExamples,
  examplesOf,
  stopChecking,
} from "./improve.ts";
import type { PictureKind } from "./pictures.ts";
import { newProject, plannedSteps, readProject, withoutStep, type Project } from "./project.ts";
import { picturesFor } from "./pictures.ts";
import { drawing, more, nothingWrong, plan, scope, solution, stages, step } from "./samples.ts";
import {
  contentOf,
  isFinished,
  nextInLine,
  nextJob,
  runJob,
  tryAgain,
  type Job,
  type Services,
  around,
  drawingSchema,
  formulaProblems,
  isInPieces,
  fits,
} from "./run.ts";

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
  Record<
    | "same"
    | "name"
    | "scope"
    | "step"
    | "verdict"
    | "proof"
    | "numbers"
    | "words"
    | "missing"
    | "drawing"
    | "more"
    | "solution"
    | "worked",
    unknown
  >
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
      if (keys.includes("results")) return say("solution", answers.solution ?? solution);
      if (keys.includes("risk")) {
        // Sometimes only its first fields are asked for.
        const whole = Object.entries(answers.scope ?? scope);
        return say("scope", Object.fromEntries(whole.filter(([key]) => keys.includes(key))));
      }
      // Asked for every roadmap, so only a "no" is worth noting.
      if (keys.includes("same")) {
        const fit = { topicIsAbout: "sensors", textIsAbout: "it", same: answers.same ?? "yes" };
        return answers.same ? say("fit", fit) : Promise.resolve(fit);
      }
      if (keys.join() === "title,summary") return say("name", answers.name);
      if (keys.includes("stages")) return say("stages", stages);
      if (keys.includes("goal")) return say("more", answers.more ?? more);
      if (keys.includes("steps")) {
        const value = plan(planned);
        planned += 2;
        return say("steps", value);
      }
      if (keys.includes("parts")) return say("worked", answers.worked ?? nothingWrong);
      if (keys.includes("explanation")) return say("step", answers.step ?? step);
      const inner = (schema as { properties: Record<string, { properties?: object }> }).properties;
      const fields = Object.keys(inner["n1"]?.properties ?? {});
      /** The same for every field, and for the first one something else. */
      const all = (first: object, others = first) =>
        Object.fromEntries(keys.map((key, i) => [key, i === 0 ? first : others]));
      if (fields.includes("verdict"))
        return say(
          "verdicts",
          all({ missing: answers.missing ?? "", verdict: answers.verdict ?? "supports" }),
        );
      if (fields.includes("quote"))
        return say("proof", all((answers.proof as object) ?? { passage: 0, quote: "" }));
      if (fields.includes("wrong"))
        return say(
          "review",
          all(
            { names: "print", wrong: "It must say 2.", code: "```python\nprint(2)\n```" },
            { names: "print", wrong: "", code: "print(3)" },
          ),
        );
      if (fields.includes("reasoning"))
        return say(
          "answers",
          all({
            reasoning: "Equal ones.",
            numbers: answers.numbers ?? (answers.words === undefined ? [1] : []),
            words: answers.words ?? "",
          }),
        );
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

it("names the old exams that shaped it, also after it was opened again from a file", async () => {
  const p = await finish(start(), model().services);
  const exam = {
    id: "01K0000000000000000000EXAM",
    title: "Exam of 2024",
    text: "1. Why?",
    kind: "exam" as const,
  };
  const url = "https://www.example.edu/2024.pdf";
  // One from the web, and one from the computer of the learner, whose name stays here.
  const withExams = {
    ...p,
    materials: [
      { ...exam, url },
      { ...exam, id: "01K0000000000000000000F11E", file: "mine.pdf", title: "My own" },
    ],
  };
  const content = (await contentOf(withExams, "test"))!;
  expect(content.sources[exam.id]).toMatchObject({
    url,
    title: exam.title,
    publisher: "example.edu",
  });
  expect(JSON.stringify(content)).not.toContain("My own");
  expect(await contentProblems(content)).toEqual([]);
  const again = (await contentOf(projectOf(content), "test"))!;
  expect(again.sources[exam.id]?.url).toBe(url);
});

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
  it("makes long lessons short by itself, and the long one stays an earlier version", async () => {
    const { p, id } = await ready();
    const long = p.written[id]!;
    const text = { id: "01LONG", type: "text" as const, body: "Many words to read. ".repeat(40) };
    const old = { ...long, step: { ...long.step, blocks: [text, ...long.step.blocks] } };
    const asked = rewriteAll({ ...p, written: { ...p.written, [id]: old } });
    expect(Object.keys(asked.wishes)).toEqual([id]);
    const done = await finish(asked, model().services);
    expect(done.wishes).toEqual({});
    expect(done.earlier[id]).toEqual([old.step]);
    expect(JSON.stringify(done.written[id])).not.toContain("Many words");
  });
  it("checks the examples of lessons from before, when the learner asks for it", async () => {
    const { p, id } = await ready();
    expect(examplesOf(p)).toMatchObject({ unchecked: [], right: plannedSteps(p).length });
    const { example: _, ...before } = p.written[id]!;
    const old: Project = { ...p, written: { ...p.written, [id]: before } };
    expect(nextJob(old)).toBeNull();
    const asked = checkExamples(old);
    expect(nextJob(asked)).toEqual({ kind: "example", step: id });
    expect(nextJob(stopChecking(asked))).toBeNull();
    const same = await finish(asked, model().services);
    expect(same.written[id]).toEqual(p.written[id]);
    expect(same.earlier).toEqual(p.earlier);

    const worked = { ...nothingWrong, wrong: "The last step.", parts: ["One step.", "It is 4 V."] };
    const mended = await finish(asked, model({ worked }).services);
    expect(mended.earlier[id]).toEqual([before.step]);
    expect(examplesOf(mended)).toMatchObject({ mended: 1, unchecked: [], waiting: [] });
    expect(JSON.stringify(mended.written[id]!.step.blocks)).toContain("It is 4 V.");
    // The old version was never checked, so it can be checked again.
    expect(examplesOf(goBackTo(mended, id, 0)).unchecked).toEqual([id]);

    const broken = model({ solution: { ...solution, canBeSolved: "no" } }).services;
    const removed = await finish(asked, broken);
    expect(removed.written[id]!.step.blocks.some((b) => b.type === "worked_example")).toBe(false);
    expect(examplesOf(removed)).toMatchObject({ removed: 1, unchecked: [] });
  });
  it("says why a change did not work, and keeps the step", async () => {
    const { p, id } = await ready();
    const done = await finish(wishFor(p, id, "Shorter"), model({ step: { title: "no" } }).services);
    expect(done.wishes[id]!.failed).toBeTruthy();
    expect(done.written[id]).toEqual(p.written[id]);
  });
  it("changes every step with one wish, also those that are written later", async () => {
    const { p } = await ready();
    const [first, second, ...others] = plannedSteps(p).map((s) => s.id);
    // The last one is not written yet, and the second one is being changed already.
    const last = others.at(-1)!;
    const { [last]: _, ...written } = p.written;
    const asked = wishForAll(wishFor({ ...p, written }, second!, "Shorter."), " Use a water tank ");
    expect(asked.rules).toEqual(["Use a water tank"]);
    expect(asked.wishes[first!]).toEqual({ text: "Use a water tank", auto: true });
    expect(asked.wishes[second!]).toEqual({ text: "Shorter. Use a water tank" });
    expect(asked.wishes[last]).toBeUndefined();

    const { services } = model();
    const told: string[] = [];
    const listening: Services = {
      ...services,
      ask: (request) => {
        if (JSON.stringify(request.schema).includes("explanation"))
          told.push(request.messages.at(-1)!.content);
        return services.ask(request);
      },
    };
    const done = await finish(asked, listening);
    expect(told).toHaveLength(plannedSteps(p).length);
    for (const words of told) expect(words).toContain("every step. When two");
    for (const words of told) expect(words).toContain('- "Use a water tank"');
    expect(done.earlier[first!]).toEqual([p.written[first!]!.step]);
    expect(done.written[last]).toBeDefined();
    // Here the learner still chooses.
    expect(Object.keys(done.wishes)).toEqual([second]);
    expect(draftReady(done, second!)).not.toBeNull();
    // Another wish before the choice: both are in the next version.
    const more = wishForAll(done, "More examples");
    expect(more.drafts).toEqual({});
    expect(more.wishes[second!]!.text).toBe("Shorter. Use a water tank. More examples");
    expect(dropRule(more, "Use a water tank").rules).toEqual(["More examples"]);
  });
  it("knows the programming languages of the other steps", async () => {
    const { p } = await ready();
    const [first, second, third] = plannedSteps(p).map((s) => s.id);
    const code = (language: string) => ({
      id: `01${language}`,
      type: "visual" as const,
      visual: { type: "code" as const, language, source: "x" },
      caption: "",
      altText: "",
    });
    const withCode = (id: string, ...languages: string[]) => ({
      ...p.written[id]!,
      step: { ...p.written[id]!.step, blocks: languages.map(code) },
    });
    const written = {
      [first!]: withCode(first!, "r"),
      [second!]: withCode(second!, "sql", "python", "text"),
      [third!]: withCode(third!, "python"),
    };
    expect(codeLanguages({ ...p, written }, first!)).toEqual(["python", "sql"]);
  });
  it("stops a change of all steps, and tries the failed ones again", async () => {
    const { p } = await ready();
    const asked = wishForAll(p, "Simpler");
    expect(rewritesOf(asked).waiting).toHaveLength(plannedSteps(p).length);
    expect(stopRewriting(asked)).toMatchObject({ wishes: {}, written: p.written });
    expect(wishForAll(p, "  ")).toBe(p);
    // Asked for one step first, and the new version is ready: it stays, for the learner to choose.
    const id = plannedSteps(p)[0]!.id;
    const one = await finish(wishFor(p, id, "Simpler"), model().services);
    expect(wishForAll(one, "Simpler").drafts[id]).toBe(one.drafts[id]);

    const failed = await finish(asked, model({ step: { title: "no" } }).services);
    expect(failed.written).toEqual(p.written);
    expect(rewritesOf(failed).failed).toHaveLength(plannedSteps(p).length);
    expect((await finish(rewriteFailed(failed), model().services)).wishes).toEqual({});

    // Saved by a version that knew no rules.
    const { rules: _, ...old } = p;
    expect(readProject(JSON.stringify(old))!.rules).toEqual([]);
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
  it("adds steps to a written roadmap, when the learner says yes", async () => {
    const { p } = await ready();
    const old = plannedSteps(p);
    const asked = askForSteps(p, " Show it to others ");
    expect(nextJob(asked)).toEqual({ kind: "extend" });
    const { services } = model();
    const proposed = await finish(asked, services);
    // Nothing changed yet, and it waits.
    expect(proposed.stages).toEqual(p.stages);
    expect(nextJob(proposed)).toBeNull();
    const [first, second, third] = proposed.addition!.stage!.steps!;
    expect([first!.needs, second!.needs, third!.needs]).toEqual([
      [old[1]!.id],
      [first!.id],
      [second!.id],
    ]);
    expect(dropAddition(proposed)).toEqual({ ...p, prompts: proposed.prompts });

    // Whoever needed the step that was taken out needs what it needed.
    const less = withoutProposed(proposed, second!.id);
    expect(less.addition!.stage!.steps!.map((s) => s.needs)).toEqual([[old[1]!.id], [first!.id]]);
    const none = [first!, second!, third!].reduce((x, s) => withoutProposed(x, s.id), proposed);
    expect(none.addition).toBeNull();
    expect(none.stages).toEqual(p.stages);

    const accepted = acceptAddition(less);
    expect(isFinished(accepted)).toBe(false);
    const done = await finish(accepted, services);
    expect(isFinished(done)).toBe(true);
    for (const { id } of old) expect(done.written[id]).toEqual(p.written[id]);
    const content = (await contentOf(done, "0"))!;
    expect(await contentProblems(content)).toEqual([]);
    expect(content.roadmap.stages.at(-1)!.title).toBe(more.title);
  });
  it("leaves the roadmap alone when the new steps repeat it", async () => {
    const { p } = await ready();
    const title = plannedSteps(p)[0]!.title;
    const again = { ...more, steps: [{ ...more.steps[0]!, title }] };
    const failed = await finish(askForSteps(p, "More"), model({ more: again }).services);
    expect(failed.addition!.failed).toContain("title of an earlier step");
    expect(failed.trouble).toBeNull();
    expect(failed.stages).toEqual(p.stages);
    // Saved by a version that did not know this.
    const { addition: _, ...old } = p;
    expect(readProject(JSON.stringify(old))!.addition).toBeNull();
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

describe("questions of every kind", () => {
  const common = {
    explanation: "Because it is so.",
    hints: ["Think of it.", "Look at the ratio."],
  };
  const kinds = {
    match: {
      task: {
        kind: "match",
        prompt: "What belongs together?",
        pairs: [
          { left: "volt", right: "voltage" },
          { left: "ampere", right: "current" },
          { left: "ohm", right: "resistance" },
        ],
        ...common,
      },
      // Shown as current, voltage, resistance.
      right: { numbers: [2, 1, 3] },
      wrong: { numbers: [1, 2, 3] },
    },
    fill: {
      task: {
        kind: "fill",
        prompt: "Two equal ones give ____.",
        accepted: ["Half", "50%"],
        ...common,
      },
      right: { words: " half." },
      wrong: { words: "double" },
    },
    several: {
      task: { ...step.practice[0], correctOptions: [3, 1] },
      right: { numbers: [1, 3] },
      wrong: { numbers: [1] },
    },
  };
  for (const [name, { task, right, wrong }] of Object.entries(kinds))
    it(`${name}: stays when a second look agrees, and goes when it does not`, async () => {
      const lesson = { ...step, practice: [task] };
      expect(blocksOf(await finish(start(), model({ step: lesson, ...right }).services))).toContain(
        "practice",
      );
      expect(
        blocksOf(await finish(start(), model({ step: lesson, ...wrong }).services)),
      ).not.toContain("practice");
    });
});

describe("several roadmaps", () => {
  const ready = async (id: string) => {
    let p = { ...start(), id };
    const { services } = model();
    for (let job = nextJob(p); job; job = nextJob(p)) p = await runJob(p, job, services);
    return { ...p, approved: true };
  };
  const none = { running: null, ahead: null };
  it("are written one after the other, and a new plan does not have to wait", async () => {
    const [a, b] = [await ready("01A"), await ready("01B")];
    expect(nextInLine([b, a], none)?.id).toBe("01A");
    expect(nextInLine([b, a], { running: "01B", ahead: null })?.id).toBe("01B");
    expect(nextInLine([b, a], { running: "01A", ahead: "01B" })?.id).toBe("01B");
    expect(nextInLine([a, { ...start(), id: "01C" }], none)?.id).toBe("01C");
    expect(nextInLine([{ ...a, paused: true }, b], none)?.id).toBe("01B");
    expect(nextInLine([{ ...a, paused: true }], none)).toBeNull();
    // A lesson that was begun is finished first.
    const begun = await runJob(a, nextJob(a)!, model().services);
    const now = { running: "01A", ahead: "01B" };
    expect(nextInLine([begun, b], now)?.id).toBe("01A");
  });
  it("saved before pausing was known wait for the learner", () => {
    const { paused: _, ...old } = start();
    expect(readProject(JSON.stringify(old))?.paused).toBe(true);
    expect(readProject(JSON.stringify(start()))?.paused).toBe(false);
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
  describe("a fact that came without a quote", () => {
    const [first, ...rest] = step.explanation;
    const bare = first!.facts.map((f) => ({ ...f, passage: 0, quote: "" }));
    const lesson = { ...step, explanation: [{ ...first!, facts: bare }, ...rest] };
    const factOf = async (answers: Answers) =>
      Object.values(
        (await finish(start(), model({ step: lesson, ...answers }).services)).written,
      )[0]!.step.claims[0];
    it("is searched for once more in every page", async () => {
      const fact = await factOf({ proof: { passage: 1, quote: sentence } });
      expect(fact).toMatchObject({ status: "supported" });
      expect(fact!.evidence[0]!.quote).toContain("divider lowers the voltage");
    });
    it("stays unproven when the quote is invented, or the judge does not agree", async () => {
      const invented = { passage: 1, quote: "Dividers were invented by the moon people." };
      expect(await factOf({ proof: invented })).toMatchObject({ status: "unsourced" });
      const proof = { passage: 1, quote: sentence };
      const refused = await factOf({ proof, verdict: "does_not_support" });
      expect(refused).toMatchObject({ status: "unsourced", evidence: [] });
    });
  });
  it("shows the judge the part of a long line where the quote is", () => {
    const line = `${"Before. ".repeat(400)}The quote itself.${" After.".repeat(400)}`;
    expect(around(line, "The quote itself.")).toContain("The quote itself.");
    expect(around(line, "The quote itself.")).toHaveLength(1200);
    expect(around("Short line.", "line")).toBe("Short line.");
  });
  it("removes a question when a second look finds another answer", async () => {
    const p = await finish(start(), model({ numbers: [2] }).services);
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
    const answers = { step: { ...step, practice: [order] } };
    // The items are shown as Round, Measure, Store.
    const right = await finish(start(), model({ ...answers, numbers: [2, 1, 3] }).services);
    expect(blocksOf(right)).toContain("practice");
    const wrong = await finish(start(), model({ ...answers, numbers: [1, 2, 3] }).services);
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
        step: { ...step, pictures: [{ card: 0, type: "code", shows: "The divider" }] },
        drawing: { ...drawing, visual: code },
      }).services,
    );
    expect(blocksOf(p)).not.toContain("visual");
  });
  it("draws music that can be played, and refuses notes without a key", async () => {
    const withMusic = (abc: string) =>
      model({
        scope: { ...scope, subject: "playing_music" },
        step: { ...step, pictures: [{ card: 0, type: "music", shows: "The scale" }] },
        drawing: { ...drawing, visual: { type: "music", abc } },
      }).services;
    const good = await finish(start(), withMusic("X:1\nM:4/4\nL:1/4\nQ:1/4=90\nK:C\nC D E F |]"));
    expect(blocksOf(good)).toContain("visual");
    expect(blocksOf(await finish(start(), withMusic("C D E F")))).not.toContain("visual");
  });
  it("asks again for a subject from an early prompt, and never draws a piano for it", async () => {
    const good = await finish(start(), model().services);
    const [first] = plannedSteps(good);
    const { step: lesson } = good.written[first!.id]!;
    const music = {
      id: "01MUSIC",
      type: "visual" as const,
      visual: { type: "music" as const, abc: "X:1" },
      caption: "",
      altText: "Two districts",
    };
    const old: Project = {
      ...good,
      scope: { ...good.scope!, subject: "music" },
      prompts: ["scope/5", "step-writer/12"],
      written: {
        ...good.written,
        [first!.id]: {
          ...good.written[first!.id]!,
          step: { ...lesson, blocks: [...lesson.blocks, music] },
        },
      },
    };
    // The others were taught as music too.
    expect(worthRewriting(old)).toMatchObject({ reason: "misdrawn" });
    expect(worthRewriting(old)!.ids).toHaveLength(4);
    expect(worthRewriting(good)).toBeNull();
    const pictures = [{ card: 0, type: "music", shows: "Two districts" }];
    const { services, asked } = model({ step: { ...step, pictures } });
    const done = await finish(rewriteAll(old), services);
    expect(asked.filter((a) => a === "scope")).toHaveLength(1);
    expect(done.scope!.subject).toBe("maths_science");
    expect(JSON.stringify(done.written)).not.toContain("X:1");
    expect(done.earlier[first!.id]!.at(-1)!.blocks).toContainEqual(music);
    expect(worthRewriting(done)).toBeNull();
  });
  it("gives a roadmap a new name when its title is about something else", async () => {
    const name = { title: "Build with sensors", summary: "Let a circuit notice light." };
    const { services, asked } = model({ same: "no", name });
    const p = await finish(start(), services);
    expect(p.scope).toMatchObject({ ...name, outcomes: scope.outcomes });
    expect(asked.slice(0, 4)).toEqual(["scope", "fit", "name", "stages"]);
    expect(asked.filter((a) => a === "fit")).toHaveLength(1);

    // Saved before titles were looked at, with lessons still to write.
    const [first] = plannedSteps(p);
    const { [first!.id]: _, ...written } = p.written;
    const cut = "Sensors and circuits: how to measure, how to read and how to manipul.";
    const old = { ...p, written, prompts: ["scope/10"], scope: { ...p.scope!, title: cut } };
    expect((await finish(old, model({ name }).services)).scope).toMatchObject(name);

    // A model that cannot name it must not stop the lessons.
    const stuck = await finish(start(), model({ same: "no", name: {} }).services);
    expect(stuck.trouble).toBeNull();
    expect(stuck.scope!.title).toBe(scope.title);
  });
  it("offers no guitar to somebody who learns the piano", async () => {
    expect(picturesFor("music", "piano Mastering all keys")).not.toContain("fretboard");
    expect(picturesFor("music", "piano Mastering all keys")).toContain("keyboard");
    expect(picturesFor("music", "guitar First chords")).not.toContain("keyboard");
    expect(picturesFor("music", "music theory")).toEqual(
      expect.arrayContaining(["keyboard", "fretboard"]),
    );
    const good = await finish(start(), model().services);
    const [first] = plannedSteps(good);
    const lesson = good.written[first!.id]!;
    const neck = {
      id: "01NECK",
      type: "visual" as const,
      visual: {
        type: "fretboard" as const,
        strings: [],
        firstFret: 1,
        frets: 4,
        dots: [],
        muted: [],
      },
      caption: "",
      altText: "Three white keys",
    };
    const piano: Project = {
      ...good,
      scope: { ...good.scope!, subject: "music", field: "piano" },
      written: {
        ...good.written,
        [first!.id]: { ...lesson, step: { ...lesson.step, blocks: [...lesson.step.blocks, neck] } },
      },
    };
    expect(worthRewriting(piano)).toEqual({ reason: "misdrawn", ids: [first!.id] });
  });
  it("turns a sketch into an illustration, and shows boxes only once", async () => {
    const pictures = ["sketch", "concept_map", "mindmap"].map((type, card) => ({
      card,
      type,
      shows: "The ratio",
    }));
    const visual = {
      type: "sketch",
      plan: "One place inside the zone.",
      width: 6,
      height: 4,
      grid: [],
      areas: [
        {
          label: "Zone",
          corners: [
            [1, 1],
            [5, 1],
            [3, 3],
          ],
        },
      ],
      circles: [],
      lines: [],
      points: [{ label: "Place", at: [3, 2] }],
      relations: [{ a: "Place", is: "inside", b: "Zone" }],
    };
    const { services, asked } = model({
      step: { ...step, pictures },
      drawing: { ...drawing, visual },
    });
    const p = await finish(start(), services);
    const { blocks } = Object.values(p.written)[0]!.step;
    expect(blocks.flatMap((b) => (b.type === "visual" ? [b.visual.type] : []))).toEqual([
      "illustration",
    ]);
    // One sketch, and three tries at the only concept map, for each of four lessons.
    expect(asked.filter((a) => a === "drawing")).toHaveLength(16);
  });
  it("asks for values where the picture is a grid", async () => {
    const pictures = [{ card: 0, type: "sketch", shows: "A raster of pixels under a zone" }];
    const visual = {
      type: "cells",
      plan: "Temperatures under one zone.",
      grid: Array.from({ length: 3 }, () => ["12", "13", "15", "18"]),
      areas: [
        {
          label: "Zone",
          corners: [
            [0, 0],
            [2, 0],
            [2, 2],
            [0, 2],
          ],
        },
      ],
      points: [],
      relations: [],
    };
    const answers = { step: { ...step, pictures }, drawing: { ...drawing, visual } };
    const text = JSON.stringify((await finish(start(), model(answers).services)).written);
    expect(text).toContain('"type":"illustration"');
    expect(text).toContain(">18</text>");
    const empty = { ...visual, grid: [["", "", "", ""]] };
    const none = { ...answers, drawing: { ...drawing, visual: empty } };
    expect(blocksOf(await finish(start(), model(none).services))).not.toContain("visual");
  });
  it("puts each picture behind its own words", async () => {
    const pictures = [2, 0, 1].map((card) => ({ card, type: "formula", shows: "The ratio" }));
    const p = await finish(start(), model({ step: { ...step, pictures } }).services);
    expect(blocksOf(p).slice(0, 6)).toEqual(["text", "visual", "text", "visual", "text", "visual"]);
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
    scope: { ...scope, subject: "writing_code" },
    step: {
      ...step,
      explanation: step.explanation.map((x) => ({ ...x, snippet })),
      pictures: [{ card: 0, type: "code", shows: "The program" }],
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

it("wants the words of a question close together on a page", () => {
  const filler = "Many other things are explained here at length, one after the other. ".repeat(30);
  const near = `${filler}\nDuring bulk fermentation the dough rises, long before the baking begins. ${filler}`;
  const apart = `Bulk goods are sold by weight. ${filler}\nCheese needs fermentation. ${filler}\nBaking powder.`;
  expect(fits("Bulk fermentation baking", "Bread", near)).toBe(true);
  expect(fits("Bulk fermentation baking", "Every word, print version", apart)).toBe(false);
});

it("sends a plan back that is in English when the learner reads French", async () => {
  const french = (p: Project) => ({ ...p, request: { ...p.request, language: "fr" } });
  const { services, asked } = model();
  const p = await runJob(french(start()), { kind: "scope" }, services);
  expect(p.trouble?.message).toContain("again in French");
  // Three rounds of three answers, each round from the beginning.
  expect(asked).toEqual(Array.from({ length: 9 }, () => "scope"));
  // Somebody who learns English in French meets a lot of it.
  const english = model({ scope: { ...scope, subject: "speaking_a_foreign_language" } });
  expect((await runJob(french(start()), { kind: "scope" }, english.services)).trouble).toBeNull();
});

it("starts a plan over with other seeds, and never stops for a title that is there already", async () => {
  const { services } = model();
  const good = services.ask.bind(services);
  let p = start();
  const seeds: number[] = [];
  const bad = {
    ...services,
    ask: (x: Parameters<Services["ask"]>[0]) => {
      seeds.push(x.seed);
      return x.seed < 5 ? Promise.resolve({}) : good(x);
    },
  };
  p = await runJob(p, nextJob(p)!, bad);
  expect(p.trouble).toBeNull();
  expect(seeds.slice(0, 5)).toEqual([1, 2, 3, 4, 5]);

  while (nextJob(p)!.kind !== "steps") p = await runJob(p, nextJob(p)!, services);
  p = await runJob(p, nextJob(p)!, services);
  const before = plannedSteps(p);
  const step = (title: string, needs: number[]) => ({
    title,
    goal: "Explain it well",
    minutes: 10,
    needs,
    topics: ["Signs", "Care"].map((label) => ({ label, detail: `${label} of it` })),
    search: title,
  });
  const n = before.length;
  const said: string[] = [];
  const next = await runJob(p, nextJob(p)!, {
    ...services,
    ask: ({ messages }) => {
      said.push(messages.at(-1)!.content);
      return Promise.resolve({
        steps: [
          step("Fresh idea", [n]),
          step(before[0]!.title.toUpperCase(), [n + 1]),
          step("Its use", [n + 1, n + 2]),
        ],
      });
    },
  });
  expect(next.trouble).toBeNull();
  expect(said).toHaveLength(2);
  expect(said[1]).toContain(`"${before[0]!.title.toUpperCase()}"`);
  const [fresh, use, ...rest] = plannedSteps(next).slice(n);
  expect([fresh!.title, use!.title, rest.length]).toEqual(["Fresh idea", "Its use", 0]);
  // What needed the copy needs the step itself.
  expect(use!.needs).toEqual([fresh!.id, before[0]!.id]);
});

it("looks up the topic itself when the names of the model lead nowhere", async () => {
  const asked: string[] = [];
  const connector = {
    id: "wikipedia" as const,
    search: (query: string) => {
      asked.push(query);
      const found = { title: "Voltage divider", url: "https://en.wikipedia.org/wiki/Divider" };
      return Promise.resolve(
        query === "Voltage dividers"
          ? [
              {
                ...found,
                publisher: "Wikipedia",
                licence: "CC BY-SA 4.0",
                kind: "encyclopedia" as const,
              },
            ]
          : [],
      );
    },
  };
  const services = { ...model().services, connectors: [connector] };
  let p = start();
  p = { ...p, request: { ...p.request, topic: "Voltage dividers" } };
  p = await runJob(p, { kind: "scope" }, services);
  for (const query of p.scope!.queries)
    p = await runJob(p, { kind: "search", query } as Job, services);
  expect(asked).toHaveLength(p.scope!.queries.length + 1);
  expect(asked.at(-1)).toBe("Voltage dividers");
  expect(Object.keys(p.pages)).toHaveLength(1);
});

it("takes a formula for a formula, and not sentences or code", () => {
  for (const tex of [
    "V_2 = V \\frac{R_2}{R_1 + R_2}",
    "\\text{Assets} = \\text{Liabilities} + \\text{Equity}",
    "\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix} \\mathbf{x} = \\mathbf{b}",
    "\\left\\{ x \\to 0 \\right\\}",
  ])
    expect(formulaProblems(tex)).toEqual([]);
  for (const tex of [
    "\\text{SELECT column1, column2, column3 FROM one_table WHERE it}",
    "SELECT name FROM employees",
    "V \\rightarrow \\text{Battery} \\quad \\text{Pushing Force}",
    "\\begin{pmatrix} 1 \\end{pmatrix} \\end{tex}",
    "\\frac{1}{2",
  ])
    expect(formulaProblems(tex)).toHaveLength(1);
});
it("draws a concept map where the model has no formula to show", async () => {
  const types: string[] = [];
  const { services } = model({
    drawing: { ...drawing, visual: { type: "formula", tex: "\\text{cell} \\to \\text{wall}" } },
  });
  const ask: Services["ask"] = (question) => {
    const shape = JSON.stringify(question.schema);
    if (shape.includes('"altText"')) types.push(/"const":"(\w+)"/.exec(shape)![1]!);
    return services.ask(question);
  };
  await finish(start(), { ...services, ask });
  expect(types.slice(0, 4)).toEqual(["formula", "formula", "formula", "concept_map"]);
});
it("notices boxes that nothing connects", () => {
  const nodes = ["a", "b", "c"].map((key) => ({ key }));
  const edge = (from: string, to: string) => ({ from, to });
  expect(isInPieces({ nodes, edges: [edge("a", "b"), edge("c", "b")] })).toBe(false);
  expect(isInPieces({ nodes, edges: [edge("a", "b")] })).toBe(true);
});
it("describes every drawing in words that the model program understands", () => {
  for (const type of [...Object.keys(drawable), "sketch", "cells"] as PictureKind[]) {
    const schema = JSON.stringify(drawingSchema(type));
    expect(schema, type).not.toMatch(/prefixItems|"items":(?:false|true)/);
  }
  expect(JSON.stringify(drawingSchema("plot"))).toContain('"minItems":2,"maxItems":2');
});
