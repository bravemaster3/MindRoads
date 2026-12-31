import {
  Step,
  newId,
  type Block,
  type Claim,
  type Id,
  type Source,
  type Step as Lesson,
} from "@mindroads/format";
import { z } from "zod";
import { DRAWING_RULES } from "./check.prompt.ts";
import { isAboutHealth } from "./health.ts";
import type { Material } from "./materials.ts";
import { GOOD_FOR, isBoxes, picturesFor, type PictureKind } from "./pictures.ts";
import { ScopeDraft, SIZES, StepsDraft, SUBJECTS } from "./plan.prompt.ts";
import {
  aboutOf,
  newProject,
  plannedSteps,
  type PlannedStep,
  type Project,
  type Request,
} from "./project.ts";
import {
  around,
  collect,
  drawingAnswer,
  drawingBlock,
  drawingProblems,
  drawingSchema,
  insertDrawing,
  isFinished,
  makeRoom,
  placed,
  reading,
  verdictStatus,
  wordsOfLesson,
  type Services,
} from "./run.ts";
import { StepDraft, buildStep, describeIssues, type Passage } from "./step-draft.ts";
import { writerGuide } from "./step-writer.prompt.ts";

/**
 * The learner's own assistant plans and writes a whole roadmap (SPEC 7.6). What it sends goes
 * through the same code as what a model on this computer writes: the plan waits for a yes, pages
 * are fetched here, and a quote counts only when it stands on such a page.
 */
export const newForAssistant = (
  id: Id,
  request: Request,
  model: string,
  materials: Material[] = [],
): Project => ({ ...newProject(id, request, model, undefined, materials), assistant: {} });

/** The model of this computer goes on. What is written stays. */
export const handOver = (p: Project): Project => {
  const { assistant, ...rest } = p;
  return assistant?.name ? { ...rest, assistant: { ...assistant, handed: true } } : rest;
};

/** What the assistant can do now. */
export type Stage = "plan" | "approval" | "write" | "done" | "refused";
export const stageOf = (p: Project): Stage =>
  p.trouble
    ? "refused"
    : !p.scope || !p.stages
      ? "plan"
      : !p.approved
        ? "approval"
        : isFinished(p)
          ? "done"
          : "write";

const StepIn = StepsDraft.shape.steps.element;
export const PlanDraft = z.strictObject({
  risk: ScopeDraft.shape.risk,
  title: ScopeDraft.shape.title,
  summary: ScopeDraft.shape.summary,
  subject: ScopeDraft.shape.subject,
  field: ScopeDraft.shape.field,
  outcomes: ScopeDraft.shape.outcomes,
  assumedKnowledge: ScopeDraft.shape.assumedKnowledge,
  stages: z
    .array(
      z.strictObject({
        title: z.string().min(3).max(50),
        goal: z.string().min(3).max(200),
        steps: z.array(StepIn).min(1).max(10),
      }),
    )
    .min(1)
    .max(12),
});
type Result<T = object> = ({ project: Project } & T) | { problem: string };

/** The learner sees the plan first. Nothing is written before they say yes. */
export const savePlan = (p: Project, input: unknown, name: string): Result => {
  if (stageOf(p) !== "plan" && stageOf(p) !== "approval")
    return { problem: "The user has accepted a plan already. Write its lessons." };
  const read = reading(PlanDraft, ({ stages }) => {
    const steps = stages.flatMap((s) => s.steps);
    const titles = steps.map((s) => s.title.toLowerCase());
    return [
      ...titles.flatMap((x, i) =>
        titles.indexOf(x) < i ? [`two lessons have the title "${steps[i]!.title}"`] : [],
      ),
      ...steps.flatMap((s, i) =>
        s.needs.some((n) => n > i)
          ? [`lesson ${i + 1} needs a lesson that does not come before it`]
          : [],
      ),
    ];
  })(input);
  if (!read.ok) return { problem: read.errors.join("; ") };
  const { risk, subject, stages, ...scope } = read.value;
  const named = { ...p, assistant: { ...p.assistant, name } };
  if (risk === "refuse")
    return { project: { ...named, trouble: { kind: "refused", message: "" } } };
  const steps: PlannedStep[] = [];
  const next = stages.map(({ title, goal, steps: own }) => {
    const now = placed(steps, own).map((s, i) => ({
      ...s,
      // Here an empty list is meant.
      ...(own[i]!.needs.length ? {} : { needs: [] }),
    }));
    steps.push(...now);
    return { id: newId(), title, goal: goal.replace(/[.\s]+$/, ""), steps: now };
  });
  return {
    project: {
      ...named,
      scope: { ...scope, subject: SUBJECTS[subject], care: risk === "care", queries: [] },
      stages: next,
      ...(p.stages ? { earlierPlan: p.stages } : {}),
    },
  };
};

/** A page that the assistant named, after the app has read it. */
export const addPage = (p: Project, page: Material): { project: Project; id: Id } => {
  const known = Object.values(p.pages).find((x) => x.text && x.source.url === page.url);
  if (known) return { project: p, id: known.source.id };
  const source: Source = {
    id: page.id,
    url: page.url!,
    title: page.title.slice(0, 300),
    kind: "other",
    accessed: page.accessed ?? new Date().toISOString(),
  };
  const pages = { ...p.pages };
  makeRoom(p, pages);
  return {
    project: { ...p, pages: { ...pages, [page.id]: { source, text: page.text } } },
    id: page.id,
  };
};
/** Looks in the manuals, textbooks and encyclopedias that the app knows. */
export const findPages = async (
  p: Project,
  query: string,
  s: Pick<Services, "fetcher" | "connectors">,
) => {
  const { pages, answered } = await collect(p, query, s);
  return {
    answered,
    found: Object.fromEntries(Object.entries(pages).filter(([id]) => !p.pages[id]?.text)),
  };
};

const isHealth = (p: Project) => !!p.scope?.care && isAboutHealth(aboutOf(p));
const kindsOf = (p: Project) => picturesFor(p.scope!.subject, aboutOf(p));
export const lessonGuide = (p: Project): string =>
  writerGuide({
    subject: p.scope!.subject,
    about: aboutOf(p),
    care: p.scope!.care,
    health: isHealth(p),
  }).join("\n\n");
export const sizeOf = ({ request }: Project) => SIZES[request.depth];
export const drawingGuide = (p: Project, type: PictureKind) => {
  if (!p.scope || !kindsOf(p).includes(type)) return null;
  return { type, goodFor: GOOD_FOR[type], rules: DRAWING_RULES[type], schema: drawingSchema(type) };
};

export const LessonDraft = StepDraft.omit({ pictures: true });
export const DrawingDraft = z.strictObject({
  card: z.int().min(0).max(6),
  type: z.enum(Object.keys(GOOD_FOR) as [PictureKind, ...PictureKind[]]),
  visual: z.record(z.string(), z.unknown()),
  caption: z.string().min(5).max(200),
  altText: z.string().min(10).max(400),
});
export interface LessonInput {
  /** The number in the plan, from 1. */
  lesson: number;
  /** The pages that its facts quote, in the order of their numbers. */
  sourceIds: readonly Id[];
  draft: unknown;
  drawings: readonly z.infer<typeof DrawingDraft>[];
  /** The assistant looked again at what seemed weak, and stands by it. */
  sure?: boolean;
}
export interface FactToJudge {
  id: Id;
  fact: string;
  quote: string;
  /** What stands around the quote, to see whether it means the same. */
  around: string;
}

/** What code can check is checked. A lesson with a mistake is not saved at all. */
export const saveLesson = (p: Project, x: LessonInput): Result<{ facts: FactToJudge[] }> => {
  if (stageOf(p) === "approval") return { problem: "The user has not accepted the plan yet." };
  const plan = plannedSteps(p)[x.lesson - 1];
  if (stageOf(p) !== "write" || !plan) return { problem: "There is no such lesson to write." };
  if (p.written[plan.id])
    return {
      problem:
        "This lesson is written already. To change it, the user can ask for a check of the lesson.",
    };
  const unknown = x.sourceIds.filter((id) => !Object.hasOwn(p.pages, id) || !p.pages[id]!.text);
  if (unknown.length) return { problem: `Unknown sourceId: ${unknown.join(", ")}` };
  const passages = x.sourceIds.map((sourceId): Passage => {
    const { source, text } = p.pages[sourceId]!;
    return { sourceId, title: source.title, text };
  });
  const parsed = LessonDraft.safeParse(x.draft);
  if (!parsed.success) return { problem: describeIssues(parsed.error).join("; ") };
  const language = p.scope!.subject === "language";
  const frame = {
    id: plan.id,
    title: plan.title,
    topics: plan.topics,
    noNumbers: language,
    ...(language ? {} : { language: p.request.language }),
    ...(isHealth(p)
      ? {
          given: [...passages, ...p.materials, ...(p.corrections?.[plan.id] ?? [])]
            .map((y) => y.text)
            .join("\n"),
        }
      : {}),
  };
  const draft = { ...parsed.data, pictures: [] };
  const build = (strict: boolean) =>
    buildStep(draft, plan.goal, plan.minutes, passages, { ...frame, strict });
  const thin = [
    ...(draft.explanation.length < 3 ? ["give at least 3 cards in explanation"] : []),
    ...(draft.practice.length < 5 ? ["give at least 5 questions, better 6"] : []),
  ];
  const built = build(!x.sure);
  if (!built.ok || (thin.length && !x.sure)) {
    const problem = [...(built.ok ? [] : built.errors), ...thin].join("; ");
    // Some of what is said against a lesson is only a guess.
    return {
      problem:
        !x.sure && build(false).ok
          ? `${problem}. If you looked again and this is right as it is, send it with sure: true`
          : problem,
    };
  }
  const bad = built.quotes.filter(
    (q) => q.result === "not_found" || q.result === "no_such_passage",
  );
  if (built.dropped.length || bad.length)
    return {
      problem: [
        ...built.dropped,
        ...bad.map(
          (q) =>
            `the quote "${q.quote}" is not in passage ${q.passage}. Copy the exact words from one place, or use passage 0 and an empty quote`,
        ),
      ].join("; "),
    };

  const lesson = wordsOfLesson(built.step);
  const cards = built.step.blocks.filter((b) => b.type === "text").map((b) => b.id);
  const problems: string[] = [];
  const kinds = kindsOf(p);
  const blocks = x.drawings.map(({ card, type, ...words }, i): [Id, Block] | null => {
    const at = `drawings.${i}`;
    if (!kinds.includes(type)) problems.push(`${at}: use one of ${kinds.join(", ")}`);
    else if (!cards[card]) problems.push(`${at}: there is no card ${card}`);
    else {
      const read = reading(drawingAnswer(type), (y) => drawingProblems(type, y, lesson))(words);
      if (read.ok) return [cards[card], drawingBlock(read.value)];
      problems.push(...read.errors.map((e) => `${at}: ${e}`));
    }
    return null;
  });
  if (new Set(x.drawings.map((d) => d.card)).size < x.drawings.length)
    problems.push("two drawings stand at the same card");
  if (x.drawings.filter((d) => isBoxes(d.type)).length > 1)
    problems.push("a concept_map and a mindmap look the same. Keep one of them");
  if (!x.drawings.length) problems.push("the lesson has no drawing. Give at least one, for card 0");
  if (problems.length) return { problem: problems.join("; ") };
  const step = Step.safeParse(
    blocks.reduce((s, b) => (b ? insertDrawing(s, b[1], b[0]) : s), built.step),
  );
  if (!step.success) return { problem: describeIssues(step.error).join("; ") };
  return {
    project: {
      ...p,
      written: { ...p.written, [plan.id]: { step: step.data, drawing: null, judged: true } },
    },
    facts: factsOf(p, step.data),
  };
};
const factsOf = (p: Project, step: Lesson): FactToJudge[] =>
  step.claims.flatMap((c) => {
    const [found] = c.evidence;
    if (!found) return [];
    const text = p.pages[found.sourceId]?.text ?? "";
    const line = text.split("\n").find((y) => y.includes(found.quote)) ?? found.quote;
    return [{ id: c.id, fact: c.text, quote: found.quote, around: around(line, found.quote) }];
  });

export const VERDICTS = ["supports", "partly", "does_not_support", "contradicts"] as const;
/** That the words exist was shown by code. Whether they prove the fact, somebody has to read. */
export const judgeFacts = (
  p: Project,
  lesson: number,
  verdicts: readonly { fact: Id; verdict: (typeof VERDICTS)[number] }[],
): Result => {
  const id = plannedSteps(p)[lesson - 1]?.id;
  const written = id ? p.written[id] : undefined;
  if (!id || !written) return { problem: "This lesson is not written yet." };
  const said = new Map(verdicts.map((v) => [v.fact, v.verdict]));
  const claims = written.step.claims.map((c): Claim => {
    const verdict = said.get(c.id);
    // Only once, and only what still waits for it.
    return c.status !== "partly_supported" || !verdict || verdict === "partly"
      ? c
      : verdictStatus(c, verdict);
  });
  return {
    project: {
      ...p,
      written: { ...p.written, [id]: { ...written, step: { ...written.step, claims } } },
    },
  };
};
