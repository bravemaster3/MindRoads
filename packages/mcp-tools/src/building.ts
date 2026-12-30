import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  DrawingDraft,
  LessonDraft,
  PlanDraft,
  VERDICTS,
  addPage,
  drawingGuide,
  findPages,
  judgeFacts,
  lessonGuide,
  plannedSteps,
  readLink,
  saveLesson,
  savePlan,
  sizeOf,
  stageOf,
  type CollectedPage,
  type Project,
} from "@mindroads/engine";
import type { Id } from "@mindroads/format";
import type { PageFetcher } from "@mindroads/host";
import { z } from "zod";
import { partOf, problem, say, type Log } from "./answer.ts";
import { BUILDING_GUIDE, LESSON_FORM, PLAN_GUIDE } from "./guide.ts";

/** Roadmaps that the learner gave to their assistant to make. No others can be reached. */
export interface BuildDesk {
  builds(): Project[];
  /** Always works on the newest version, so that nothing the learner does meanwhile is lost. */
  change(roadmap: Id, act: (p: Project) => Project): Promise<void>;
  fetcher: PageFetcher;
}

const id = z.string().min(1).max(64);
const looks = { readOnlyHint: true, openWorldHint: false };
const fetches = { readOnlyHint: false, destructiveHint: false, openWorldHint: true };
const saves = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
/** The way to the app closes after 50 seconds. */
const PATIENCE = 40_000;

export const lessonsToWrite = (p: Project) => {
  if (stageOf(p) !== "write") return [];
  const open = plannedSteps(p).flatMap((s, i) =>
    p.written[s.id] ? [] : [{ lesson: i + 1, title: s.title, id: s.id }],
  );
  // The learner may want to begin somewhere else.
  return [...open.filter((x) => x.id === p.first), ...open.filter((x) => x.id !== p.first)].map(
    ({ lesson, title }) => ({ lesson, title }),
  );
};
const NEXT = {
  plan: "Make a plan with save_plan.",
  approval:
    "The user has to accept the plan in Mindroads first. Ask them to do that, and stop. If they want another plan, you may send one.",
  write: "Write the lessons in lessonsToWrite.",
  done: "Everything is written.",
  refused: "This one was refused. There is nothing to do.",
};
export const buildInList = (p: Project) => ({
  kind: "build",
  request: p.id,
  title: p.scope?.title ?? p.request.topic,
  next: NEXT[stageOf(p)],
});

/** The plan with numbers in place of ids. */
const planOf = (p: Project) => {
  const steps = plannedSteps(p);
  return p.stages?.map((stage) => ({
    title: stage.title,
    goal: stage.goal,
    lessons: (stage.steps ?? []).map((s) => ({
      lesson: steps.indexOf(s) + 1,
      title: s.title,
      goal: s.goal,
      minutes: s.minutes,
      needs: s.needs.map((n) => steps.findIndex((y) => y.id === n) + 1).filter((n) => n > 0),
      topics: s.topics.map(({ label, detail }) => ({ label, detail })),
      search: s.search,
      written: p.written[s.id] !== undefined,
    })),
  }));
};

export const addBuilding = (server: McpServer, desk: BuildDesk, log: Log) => {
  const find = (request: string) => desk.builds().find((p) => p.id === request);
  const missing = () => problem("There is no such request. Use list_requests.");
  /** Answers in time. What takes longer goes on, and is there at the next call. */
  const inTime = async <T>(work: Promise<T>): Promise<T | "slow"> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const slow = new Promise<"slow">((resolve) => {
      timer = setTimeout(() => resolve("slow"), PATIENCE);
    });
    try {
      return await Promise.race([work, slow]);
    } finally {
      clearTimeout(timer);
    }
  };
  const SLOW = "Mindroads is still reading. Call this again with the same words in a moment.";

  server.registerTool(
    "get_building_guide",
    {
      description:
        "How to plan and write a roadmap in Mindroads. Read this before you build, and once more when the plan is accepted: then it also says how to write a lesson.",
      inputSchema: { request: id },
      annotations: looks,
    },
    ({ request }) => {
      const p = find(request);
      if (!p) return missing();
      log("get_building_guide", "");
      return say(
        [
          BUILDING_GUIDE,
          ...(stageOf(p) === "write" ? [lessonGuide(p), LESSON_FORM] : [PLAN_GUIDE]),
        ].join("\n\n"),
      );
    },
  );
  server.registerTool(
    "read_request",
    {
      description:
        "What the user wants to learn, the plan if there is one, and what is left to do.",
      inputSchema: { request: id },
      annotations: looks,
    },
    ({ request }) => {
      const p = find(request);
      if (!p) return missing();
      log("read_request", p.scope?.title ?? p.request.topic);
      const { stages, steps } = sizeOf(p);
      const { topic, purpose, level, language, wishes } = p.request;
      return say({
        topic,
        purpose,
        level,
        language,
        size: `About ${stages} stages with ${steps} lessons each. More only when a course plan or an exam needs it.`,
        next: NEXT[stageOf(p)],
        lessonsToWrite: lessonsToWrite(p),
        wishesForThePlan: wishes ?? [],
        wishesForEveryLesson: p.rules,
        texts: p.materials.map((m) => ({ id: m.id, title: m.title, url: m.url })),
        title: p.scope?.title,
        plan: planOf(p),
        earlierPlan: p.stages
          ? undefined
          : p.earlierPlan?.map((s) => ({
              title: s.title,
              lessons: (s.steps ?? []).map((x) => x.title),
            })),
        pages: Object.values(p.pages).map(({ source }) => ({
          sourceId: source.id,
          title: source.title,
          url: source.url,
        })),
      });
    },
  );
  server.registerTool(
    "read_material",
    {
      description: "A text or file that the user gave for this roadmap, in parts.",
      inputSchema: { request: id, id, part: z.int().min(1).max(20).default(1) },
      annotations: looks,
    },
    ({ request, id: wanted, part }) => {
      const found = find(request)?.materials.find((m) => m.id === wanted);
      if (!found) return problem("There is no such text. read_request names them.");
      log("read_material", found.title);
      return say({ title: found.title, ...partOf(found.text, part) });
    },
  );
  server.registerTool(
    "save_plan",
    {
      description:
        "Send the whole plan. The user looks at it in Mindroads and accepts it or asks for changes. Then stop and tell them.",
      inputSchema: {
        request: id,
        plan: PlanDraft,
        writtenBy: z.string().min(1).max(60).describe("Your model name"),
      },
      annotations: saves,
    },
    async ({ request, plan, writtenBy }) => {
      const p = find(request);
      if (!p) return missing();
      const result = savePlan(p, plan, writtenBy);
      if ("problem" in result) {
        log("save_plan", result.problem);
        return problem(`Not saved. ${result.problem}`);
      }
      await desk.change(request, (now) => {
        const again = savePlan(now, plan, writtenBy);
        return "problem" in again ? now : again.project;
      });
      log("save_plan", plan.title);
      return say(
        plan.risk === "refuse"
          ? "Mindroads does not make this roadmap. Tell the user."
          : "Saved. Now stop, and ask the user to look at the plan in Mindroads and accept it there.",
      );
    },
  );

  const keepPages = (request: Id, found: Record<Id, CollectedPage>) =>
    desk.change(request, (p) => ({ ...p, pages: { ...p.pages, ...found } }));
  const listed = ([sourceId, { source, text }]: [string, CollectedPage]) => ({
    sourceId,
    title: source.title,
    url: source.url,
    parts: partOf(text, 1).parts,
  });
  server.registerTool(
    "find_sources",
    {
      description:
        "Looks for pages about one idea in the manuals, open textbooks, papers and encyclopedias that Mindroads knows. Gives a sourceId for each page it could read.",
      inputSchema: {
        request: id,
        query: z.string().min(2).max(80).describe("One idea, in English, such as Voltage divider"),
      },
      annotations: fetches,
    },
    async ({ request, query }) => {
      const p = find(request);
      if (!p) return missing();
      log("find_sources", query);
      const work = findPages(p, query, { fetcher: desk.fetcher }).then(async (x) => {
        await keepPages(request, x.found);
        return x;
      });
      const result = await inTime(work);
      if (result === "slow") return problem(SLOW);
      const pages = Object.entries(result.found).map(listed);
      return pages.length
        ? say(pages)
        : problem(
            result.answered
              ? "Nothing new was found. Try another word, or give an address to add_source. Pages from before are in read_request."
              : "The libraries did not answer. Try add_source with an address.",
          );
    },
  );
  server.registerTool(
    "add_source",
    {
      description:
        "Give the address of a page or a PDF. Mindroads reads it itself and gives a sourceId. Quotes must come from the text that Mindroads read.",
      inputSchema: { request: id, url: z.url({ protocol: /^https?$/ }).max(2000) },
      annotations: fetches,
    },
    async ({ request, url }) => {
      if (!find(request)) return missing();
      log("add_source", url);
      const work = readLink(desk.fetcher, url).then(async ({ material }) => {
        let sourceId = "";
        await desk.change(request, (p) => {
          const added = addPage(p, material);
          sourceId = added.id;
          return added.project;
        });
        return { sourceId, title: material.title, ...partOf(material.text, 1) };
      });
      try {
        const result = await inTime(work);
        return result === "slow" ? problem(SLOW) : say(result);
      } catch (error) {
        const why = error instanceof Error ? error.message : "unknown";
        return problem(`Mindroads could not read this page (${why}). Try another one.`);
      }
    },
  );
  server.registerTool(
    "get_drawing_guide",
    {
      description: "The rules and the exact form for one kind of drawing.",
      inputSchema: { request: id, type: DrawingDraft.shape.type },
      annotations: looks,
    },
    ({ request, type }) => {
      const p = find(request);
      if (!p) return missing();
      log("get_drawing_guide", type);
      const guide = drawingGuide(p, type);
      return guide ? say(guide) : problem("This kind does not fit the subject. Take another.");
    },
  );
  server.registerTool(
    "save_lesson",
    {
      description:
        "Send one whole lesson. Code checks its form, its quotes, its sums and its drawings. If something is wrong, nothing is saved and you get the reasons.",
      inputSchema: {
        request: id,
        lesson: z.int().min(1).max(500).describe("The number of the lesson in the plan"),
        sourceIds: z.array(id).max(20),
        content: LessonDraft,
        drawings: z.array(DrawingDraft).max(3),
        sure: z
          .boolean()
          .default(false)
          .describe("Only after a refusal that offers it, when you looked again"),
      },
      annotations: saves,
    },
    async ({ request, lesson, sourceIds, content, drawings, sure }) => {
      const p = find(request);
      if (!p) return missing();
      const result = saveLesson(p, { lesson, sourceIds, draft: content, drawings, sure });
      const title = plannedSteps(p)[lesson - 1]?.title ?? "";
      if ("problem" in result) {
        log("save_lesson", `${lesson}. ${title}: ${result.problem}`);
        return problem(`Not saved. ${result.problem}`);
      }
      const step = plannedSteps(p)[lesson - 1]!.id;
      await desk.change(request, (now) => ({
        ...now,
        written: { ...now.written, [step]: result.project.written[step]! },
      }));
      log("save_lesson", `${lesson}. ${title}`);
      const left = lessonsToWrite(result.project);
      return say({
        saved: true,
        factsToJudge: result.facts,
        next: `${result.facts.length ? "Call judge_facts for these facts. " : ""}${
          left[0]
            ? `Then write lesson ${left[0].lesson}. ${left.length} left.`
            : "That was the last lesson. Tell the user."
        }`,
      });
    },
  );
  server.registerTool(
    "judge_facts",
    {
      description:
        "Say for each fact of a saved lesson whether the words around its quote prove it. A fact that they do not prove is shown without a source.",
      inputSchema: {
        request: id,
        lesson: z.int().min(1).max(500),
        verdicts: z
          .array(z.strictObject({ fact: id, verdict: z.enum(VERDICTS) }))
          .min(1)
          .max(20),
      },
      annotations: saves,
    },
    async ({ request, lesson, verdicts }) => {
      const p = find(request);
      if (!p) return missing();
      const result = judgeFacts(p, lesson, verdicts);
      if ("problem" in result) return problem(result.problem);
      log("judge_facts", `${lesson}. ${plannedSteps(p)[lesson - 1]!.title}`);
      await desk.change(request, (now) => {
        const again = judgeFacts(now, lesson, verdicts);
        return "problem" in again ? now : again.project;
      });
      return say("Saved.");
    },
  );
};
