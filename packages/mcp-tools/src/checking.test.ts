import {
  markLooked,
  codeOf,
  newCheck,
  newSorting,
  projectOf,
  propose,
  questionsLeft,
  sortInto,
  type Check,
  type PaperQuestion,
  type Project,
  type Sorting,
} from "@mindroads/engine";
import { newId, type Block, type Id } from "@mindroads/format";
import { beforeEach, expect, it } from "vitest";
import { makeContent, makeStep, textBlock } from "../../format/src/testing.ts";
import { answerTo, createLearnerServer, type Desk } from "./checking.ts";

let project: Project;
let secret: Project;
let check: Check;
let log: string[];
let sorting: Sorting | null;
const question = (n: number, text = `What is blood number ${n}?`): PaperQuestion => ({
  at: n,
  text,
  options: ["Red", "Blue"],
  right: [0],
  picture: false,
  opens: n,
});
const questions = [question(0), question(1, `Begin ${"long ".repeat(400)} the end?`)];
beforeEach(async () => {
  project = projectOf(
    await makeContent([[makeStep("Blood", [textBlock("Wrong.")]), makeStep("B")]]),
  );
  secret = projectOf(await makeContent([[makeStep("Private")]]));
  check = newCheck(project.id, [project.stages![0]!.steps![0]!.id]);
  log = [];
  sorting = null;
});
const desk: Desk = {
  builds: () => [],
  change: () => Promise.resolve(),
  fetcher: { fetchPage: () => Promise.reject(new Error("no internet here")) },
  requests: () => (check.open ? [{ check, project }] : []),
  propose: (_: Id, given) => {
    const made = propose(check, project, given, newId());
    if ("problem" in made) return Promise.resolve(made.problem);
    check = made.check;
    return Promise.resolve(null);
  },
  looked: (_, step, by, note) => {
    check = markLooked(check, project, step, by, note);
    return Promise.resolve();
  },
  sortings: () => (sorting?.open ? [{ sorting, project, questions }] : []),
  sort: (_, by, homes) => {
    const made = sortInto(sorting!, project, questions, homes, by);
    sorting = made.sorting;
    const left = questionsLeft(sorting, project, questions).size;
    return Promise.resolve({ problems: made.problems, left });
  },
};
const send = async (method: string, params: object = {}) => {
  const line = JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
  const make = () => createLearnerServer(desk, (tool) => void log.push(tool));
  return (JSON.parse((await answerTo(make, line))!) as { result: Record<string, unknown> }).result;
};
const call = async (name: string, args: object = {}) => {
  const result = (await send("tools/call", { name, arguments: args })) as {
    content: { text: string }[];
    isError?: boolean;
  };
  return { text: result.content[0]!.text, failed: result.isError === true };
};

it("speaks the protocol with every message alone", async () => {
  const hello = await send("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "x", version: "1" },
  });
  expect(hello["serverInfo"]).toMatchObject({ name: "mindroads" });
  const { tools } = (await send("tools/list")) as { tools: { name: string }[] };
  expect(tools.map((t) => t.name)).toEqual([
    "get_checking_guide",
    "list_requests",
    "read_lesson",
    "read_source",
    "propose_fix",
    "finish_lesson",
    "get_building_guide",
    "read_request",
    "read_material",
    "save_plan",
    "find_sources",
    "add_source",
    "get_drawing_guide",
    "save_lesson",
    "judge_facts",
    "get_sorting_guide",
    "read_questions",
    "save_homes",
  ]);
  const note = JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" });
  expect(await answerTo(() => createLearnerServer(desk), note)).toBeNull();
});

it("goes from the request to a proposal and to the end", async () => {
  expect(JSON.parse((await call("list_requests")).text)).toMatchObject([
    { request: project.id, lessonsToCheck: [{ lesson: 1, title: "Blood" }] },
  ]);
  const at = { request: project.id, lesson: 1 };
  const lesson = JSON.parse((await call("read_lesson", at)).text) as { blocks: object[] };
  const block = { ...lesson.blocks[0]!, body: "Right." };
  const fix = { ...at, block, reason: "It was not right.", weight: "wrong" };
  expect((await call("propose_fix", fix)).failed).toBe(false);
  expect((await call("propose_fix", { ...fix, block: { ...block, id: "x" } })).failed).toBe(true);
  expect(check.fixes).toHaveLength(1);
  // The lesson itself is as it was.
  expect(project.written[check.lessons[0]!]!.step.blocks[0]).toMatchObject({ body: "Wrong." });
  const end = await call("finish_lesson", { ...at, checkedBy: "Claude", note: "One mistake." });
  expect(end.text).toContain("All done");
  expect(JSON.parse((await call("list_requests")).text)).toEqual([]);
  expect(log).toContain("propose_fix");
});

it("shows nothing that was not asked for", async () => {
  expect((await call("read_lesson", { request: project.id, lesson: 2 })).failed).toBe(true);
  expect((await call("read_lesson", { request: secret.id, lesson: 1 })).failed).toBe(true);
  for (const sourceId of ["constructor", "x"])
    expect((await call("read_source", { request: project.id, sourceId })).failed).toBe(true);
  const url = "https://example.org/a";
  const pageOf = (source: Id) => ({
    source: { id: source, title: "Page", url },
    text: "All of the page.",
  });
  const [mine, other] = [newId(), newId()];
  const first = project.written[check.lessons[0]!]!;
  const link = { id: newId(), type: "resource", sourceId: mine, why: "More" };
  project = {
    ...project,
    pages: { [mine]: pageOf(mine), [other]: pageOf(other) } as unknown as Project["pages"],
    written: {
      ...project.written,
      [first.step.id]: {
        ...first,
        step: { ...first.step, blocks: [...first.step.blocks, link as Block] },
      },
    },
  };
  const read = (sourceId: Id) => call("read_source", { request: project.id, sourceId });
  expect((await read(mine)).text).toContain("All of the page.");
  expect((await read(other)).failed).toBe(true);
  project = { ...project, corrections: {}, rules: ["a private wish"] };
  expect((await call("read_lesson", { request: project.id, lesson: 1 })).text).not.toContain(
    "private wish",
  );
});

it("puts exam questions under lessons, only when that was asked", async () => {
  const request = project.id;
  for (const tool of ["get_sorting_guide", "read_questions"])
    expect((await call(tool, { request })).failed).toBe(true);
  sorting = newSorting(request, "assistant");
  expect((await call("get_sorting_guide", { request })).text).toContain("1. Blood");
  const batch = JSON.parse((await call("read_questions", { request })).text) as {
    left: number;
    questions: { question: string; text: string; official: string[] }[];
  };
  expect(batch.left).toBe(2);
  expect(batch.questions[0]).toMatchObject({ official: ["Red"] });
  expect(batch.questions[1]!.text.length).toBeLessThan(1000);
  expect(batch.questions[1]!.text).toMatch(/^Begin.*the end\?$/s);
  const save = (homes: object[]) => call("save_homes", { request, sortedBy: "Claude", homes });
  const [first, second] = questions.map(codeOf);
  expect((await save([{ question: first, lessons: [9] }])).failed).toBe(true);
  const half = await save([
    { question: first, lessons: [1], doubt: "It is old." },
    { question: "x", lessons: [1] },
  ]);
  expect(half.failed).toBe(false);
  expect(half.text).toContain("1 questions are left");
  expect((await save([{ question: second, lessons: [] }])).text).toContain("All done");
  expect(sorting.homes[first!]).toEqual({ lessons: [check.lessons[0]], doubt: "It is old." });
  expect((await call("read_questions", { request })).failed).toBe(true);
});

it("hands over the change that the keeper wrote after a comment, for that lesson only", async () => {
  const [one, two] = project.stages![0]!.steps!.map((s) => s.id) as [Id, Id];
  check = newCheck(project.id, [one, two], undefined, undefined, { [one]: "Say the colour." });
  const read = async (lesson: number) =>
    JSON.parse((await call("read_lesson", { request: project.id, lesson })).text) as object;
  expect(await read(1)).toMatchObject({ changeWantedByTheUser: "Say the colour." });
  expect(await read(2)).not.toHaveProperty("changeWantedByTheUser");
});
