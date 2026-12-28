import {
  newId,
  sourcesUsedBy,
  wordCount,
  type Block,
  type Id,
  type Source,
  type Step,
} from "@mindroads/format";
import { rank } from "@mindroads/retrieval";
import { LONGEST_WISH, pointsOf } from "./materials.ts";
import { picturesFor } from "./pictures.ts";
import {
  aboutOf,
  plannedSteps,
  withoutStep,
  type PlannedStep,
  type Project,
  type Written,
} from "./project.ts";

/** How a learner changes what was made: a wish becomes a new version, and the learner chooses. */
const KEEP = 10;

const without = <T>(record: Record<Id, T>, id: Id): Record<Id, T> => {
  const { [id]: _, ...rest } = record;
  return rest;
};

export const wishFor = (p: Project, id: Id, text: string): Project => ({
  ...p,
  drafts: without(p.drafts, id),
  wishes: { ...p.wishes, [id]: { text: text.trim().slice(0, LONGEST_WISH) } },
});
const MAX_RULES = 12;
/** All rules go into every lesson, and the model has to read the sources too. */
const RULES_ROOM = 4000;
export const withRule = (rules: readonly string[], rule: string): string[] => {
  let room = RULES_ROOM;
  return [...rules.filter((x) => x !== rule), rule]
    .slice(-MAX_RULES)
    .reverse()
    .filter((x) => (room -= x.length) >= 0)
    .reverse();
};
/**
 * One wish for all steps. New versions take the place of the old ones by themselves, because
 * nobody wants to choose twelve times. A step that the learner is changing already gets both
 * wishes, and there they still choose.
 */
export const wishForAll = (p: Project, text: string): Project => {
  const rule = text.trim().slice(0, LONGEST_WISH);
  if (!rule) return p;
  const wishes = { ...p.wishes };
  const drafts = { ...p.drafts };
  for (const { id } of plannedSteps(p)) {
    if (!p.written[id]) continue;
    const open = p.wishes[id]?.failed ? undefined : p.wishes[id];
    // One without words is written from the start, and follows the rules anyway.
    if (open?.auto && !open.text) continue;
    // The learner asked the same for this step alone, before asking it for all.
    if (open?.text === rule) continue;
    wishes[id] = open
      ? { ...open, text: `${open.text.replace(/[.\s]+$/, "")}. ${rule}` }
      : { text: rule, auto: true };
    delete drafts[id];
  }
  return { ...p, rules: withRule(p.rules, rule), wishes, drafts };
};
/** Steps that are written from now on no longer follow it. Those that are written stay. */
export const dropRule = (p: Project, rule: string): Project => ({
  ...p,
  rules: p.rules.filter((x) => x !== rule),
});
/** The same for its new words. It keeps its place, because the last one counts most. */
export const changeRule = (p: Project, rule: string, text: string): Project => {
  const next = text.trim().slice(0, LONGEST_WISH);
  if (!next) return dropRule(p, rule);
  return { ...p, rules: [...new Set(p.rules.map((x) => (x === rule ? next : x)))] };
};
const autoWishes = (p: Project, failed: boolean) =>
  Object.keys(p.wishes).filter((id) => p.wishes[id]!.auto && !!p.wishes[id]!.failed === failed);
export const rewritesOf = (p: Project) => ({
  waiting: autoWishes(p, false),
  failed: autoWishes(p, true),
});
/** The steps that wait for their new version stay as they are. */
export const stopRewriting = (p: Project): Project => autoWishes(p, false).reduce(dropWish, p);
export const rewriteFailed = (p: Project): Project => ({
  ...p,
  wishes: {
    ...p.wishes,
    ...Object.fromEntries(
      autoWishes(p, true).map((id) => [id, { text: p.wishes[id]!.text, auto: true }]),
    ),
  },
});

/** Lessons from before were long. This is for one that is worth making short. */
const LONG = 110;
export const isLong = (step: Step): boolean =>
  step.blocks.some((b) => b.type === "text" && wordCount(b.body) > LONG);
/** Prompts from "scope/9" on know what kind of subject a topic is. */
export const hasSureSubject = (p: Project): boolean =>
  p.prompts.some((x) => x.startsWith("scope/") && Number(x.slice(6)) >= 9);
const INSTRUMENTS = ["keyboard", "fretboard", "music"] as const;
/** Pianos in a lesson about maps: it was written for another subject. */
const isMisdrawn = (p: Project, step: Step) => {
  const fitting = p.scope && hasSureSubject(p) ? picturesFor(p.scope.subject, aboutOf(p)) : [];
  const wrong = INSTRUMENTS.filter((x) => !fitting.includes(x));
  return step.blocks.some((b) => b.type === "visual" && wrong.some((x) => x === b.visual.type));
};

/** Lessons that are worth writing again, and why. */
export const worthRewriting = (p: Project): { reason: "long" | "misdrawn"; ids: Id[] } | null => {
  // Somebody else decided how long its lessons are and what they show.
  if (p.opened) return null;
  // Lessons of an earlier plan are kept, but nobody reads them.
  const planned = new Set(plannedSteps(p).map((s) => s.id));
  const all = Object.entries(p.written).filter(([id]) => planned.has(id) && !p.drafts[id]);
  if (all.some(([, w]) => isMisdrawn(p, w.step)))
    return {
      reason: "misdrawn",
      // With the wrong subject the lessons without a picture were taught wrongly too.
      ids: all
        .filter(([, w]) => !hasSureSubject(p) || isMisdrawn(p, w.step) || isLong(w.step))
        .map(([id]) => id),
    };
  const long = all.filter(([, w]) => isLong(w.step)).map(([id]) => id);
  return long.length ? { reason: "long", ids: long } : null;
};
/** All of them at once, without asking for each. What was there stays an earlier version. */
export const rewriteAll = (p: Project): Project => ({
  ...p,
  paused: false,
  wishes: {
    ...p.wishes,
    ...Object.fromEntries(
      (worthRewriting(p)?.ids ?? []).flatMap((id) =>
        !p.wishes[id] || p.wishes[id].failed ? [[id, { text: "", auto: true }]] : [],
      ),
    ),
  },
});
export const dropWish = (p: Project, id: Id): Project => ({
  ...p,
  drafts: without(p.drafts, id),
  wishes: without(p.wishes, id),
});
export const draftReady = (p: Project, id: Id): Step | null => {
  const draft = p.drafts[id];
  return draft?.judged && draft.drawing === null ? draft.step : null;
};

export const replace = (p: Project, id: Id, next: Written): Project => {
  const old = p.written[id];
  return {
    ...p,
    written: { ...p.written, [id]: next },
    earlier: old
      ? { ...p.earlier, [id]: [...(p.earlier[id] ?? []), old.step].slice(-KEEP) }
      : p.earlier,
  };
};
export const keepDraft = (p: Project, id: Id): Project =>
  draftReady(p, id) ? dropWish(replace(p, id, p.drafts[id]!), id) : p;

const hasExample = (w: Written) => w.step.blocks.some((b) => b.type === "worked_example");
/** Worked examples that nobody has solved a second time, what waits, and what came out. */
export const examplesOf = (p: Project) => {
  const all = plannedSteps(p).flatMap(({ id }) => {
    const w = p.written[id];
    return w ? [{ id, w }] : [];
  });
  const open = all.filter(({ id, w }) => !w.example && !p.drafts[id] && hasExample(w));
  const waits = new Set(p.recheck);
  const count = (x: Written["example"]) => all.filter(({ w }) => w.example === x).length;
  return {
    unchecked: open.map((x) => x.id),
    waiting: open.filter((x) => waits.has(x.id)).map((x) => x.id),
    right: count("right"),
    mended: count("mended"),
    removed: count("removed"),
  };
};
export const checkExamples = (p: Project): Project => ({
  ...p,
  recheck: examplesOf(p).unchecked,
});
export const stopChecking = (p: Project): Project => ({ ...p, recheck: [] });

/** The version from before comes back, and the one of now becomes an earlier one. */
export const goBackTo = (p: Project, id: Id, index: number): Project => {
  const step = p.earlier[id]?.[index];
  if (!step) return p;
  const rest = { ...p, earlier: { ...p.earlier, [id]: p.earlier[id]!.toSpliced(index, 1) } };
  return replace(rest, id, { step, drawing: null, judged: true });
};

/** The plan is made again from the start, with the wish of the learner in it. */
export const planAgain = (p: Project, wish: string): Project => {
  // What the exams ask is put together once more. That takes some minutes, but no new reading.
  const { exam: _, ...rest } = p;
  return {
    ...rest,
    request: {
      ...p.request,
      wishes: [...(p.request.wishes ?? []), wish.trim().slice(0, LONGEST_WISH)],
    },
    stages: null,
    earlierPlan: p.stages,
  };
};
export const planBefore = (p: Project): Project =>
  p.earlierPlan
    ? {
        ...p,
        stages: p.earlierPlan,
        earlierPlan: p.stages,
        ...(p.earlierOutcomes && p.scope
          ? {
              scope: { ...p.scope, outcomes: p.earlierOutcomes },
              earlierOutcomes: p.scope.outcomes,
            }
          : {}),
      }
    : p;

/** Another plan for a roadmap that is written. Lessons that still fit find their place in it. */
export const askForPlan = (p: Project, wish: string): Project =>
  wish.trim()
    ? {
        ...p,
        revision: { wish: wish.trim().slice(0, LONGEST_WISH), outcomes: [], stages: null },
      }
    : p;
export const dropRevision = (p: Project): Project => ({ ...p, revision: null });
export const isRevisionReady = (p: Project): boolean =>
  !!p.revision?.stages && p.revision.stages.every((s) => s.steps !== null);
/** What would become of the lessons that are there, and what the new plan leaves out. */
export const compareRevision = (p: Project) => {
  const next = (p.revision?.stages ?? []).flatMap((s) => s.steps ?? []);
  const ids = new Set(next.map((s) => s.id));
  const taught = new Set(next.flatMap((s) => s.covers ?? []));
  return {
    gone: plannedSteps(p).filter((s) => !ids.has(s.id)),
    missing: pointsOf(p).filter((x) => !taught.has(x)),
    /** What happens to a lesson of the new plan. */
    fate: (s: PlannedStep): "new" | "again" | "stays" =>
      !p.written[s.id] ? "new" : s.covers?.length ? "again" : "stays",
  };
};
export const withoutRevised = (p: Project, id: Id): Project => {
  if (!p.revision?.stages) return p;
  const { stages } = withoutStep({ ...p, stages: p.revision.stages }, id);
  return { ...p, revision: { ...p.revision, stages } };
};
/** A lesson that the new plan leaves out gets a place in it, in the stage that is most like it. */
export const keepInRevision = (p: Project, id: Id): Project => {
  const lesson = compareRevision(p).gone.find((s) => s.id === id);
  const stages = p.revision?.stages;
  if (!lesson || !stages?.length) return p;
  const words = (s: PlannedStep) =>
    [s.title, s.goal, ...s.topics.flatMap((t) => [t.label, t.detail])].join(" ");
  const [best] = rank(
    words(lesson),
    stages.map((s) => ({
      sourceId: s.id,
      title: s.title,
      text: [s.goal, ...(s.steps ?? []).map(words)].join(" "),
    })),
    1,
  );
  const home = best?.sourceId ?? stages[0]!.id;
  const planned = new Set(stages.flatMap((s) => s.steps ?? []).map((s) => s.id));
  const step = { ...lesson, needs: lesson.needs.filter((n) => planned.has(n)) };
  return {
    ...p,
    revision: {
      ...p.revision!,
      stages: stages.map((s) => (s.id === home ? { ...s, steps: [...(s.steps ?? []), step] } : s)),
    },
  };
};
/**
 * Lessons that have to teach points of the course plan are written again, because nobody knows
 * whether they do. The old version stays an earlier one.
 */
export const acceptRevision = (p: Project): Project => {
  if (!p.revision || !isRevisionReady(p)) return p;
  const { wish, outcomes, stages } = p.revision;
  const { fate } = compareRevision(p);
  const again = stages!.flatMap((s) => s.steps ?? []).filter((s) => fate(s) === "again");
  return {
    ...p,
    revision: null,
    stages,
    earlierPlan: p.stages,
    ...(outcomes.length
      ? { scope: { ...p.scope!, outcomes }, earlierOutcomes: p.scope!.outcomes }
      : {}),
    rules: withRule(p.rules, wish),
    first: null,
    wishes: {
      ...p.wishes,
      ...Object.fromEntries(
        again.flatMap(({ id }) =>
          // What the learner asked for one lesson alone is not lost.
          p.wishes[id] && !p.wishes[id].auto && !p.wishes[id].failed
            ? []
            : [[id, { text: wish, auto: true }]],
        ),
      ),
    },
  };
};

/** The learner misses something in the plan. What is there stays, and the new steps come after it. */
export const askForSteps = (p: Project, wish: string): Project =>
  wish.trim() ? { ...p, addition: { wish: wish.trim().slice(0, LONGEST_WISH) } } : p;
export const dropAddition = (p: Project): Project => ({ ...p, addition: null });
/** Takes one step out of the proposal. The last one takes the proposal with it. */
export const withoutProposed = (p: Project, id: Id): Project => {
  const stage = p.addition?.stage;
  if (!stage?.steps?.some((s) => s.id === id)) return p;
  // In the place where it will stand, so that needs are mended as everywhere else.
  const { stages } = withoutStep({ ...p, stages: [...p.stages!, stage] }, id);
  const left = stages!.find((s) => s.id === stage.id);
  return left ? { ...p, addition: { ...p.addition!, stage: left } } : dropAddition(p);
};
export const acceptAddition = (p: Project): Project =>
  p.addition?.stage ? { ...p, stages: [...(p.stages ?? []), p.addition.stage], addition: null } : p;

/** Adds a page or a video that the learner found, before the questions. */
export const addResource = (p: Project, id: Id, source: Omit<Source, "id">, why = ""): Project => {
  const written = p.written[id];
  if (!written) return p;
  const known = Object.values(p.pages).find((x) => x.source.url === source.url)?.source.id;
  const sourceId = known ?? newId();
  if (written.step.blocks.some((b) => b.type === "resource" && b.sourceId === sourceId)) return p;
  const block: Block = { id: newId(), type: "resource", sourceId, why };
  return {
    ...p,
    pages: known
      ? p.pages
      : { ...p.pages, [sourceId]: { source: { ...source, id: sourceId }, text: "" } },
    written: {
      ...p.written,
      [id]: {
        ...written,
        step: { ...written.step, blocks: insertResource(written.step.blocks, block) },
      },
    },
  };
};
export const removeBlock = (p: Project, id: Id, block: Id): Project => {
  const written = p.written[id];
  if (!written || written.step.blocks.length <= 1) return p;
  const blocks = written.step.blocks.filter((b) => b.id !== block);
  return {
    ...p,
    written: { ...p.written, [id]: { ...written, step: { ...written.step, blocks } } },
  };
};

const insertResource = (blocks: readonly Block[], block: Block): Block[] => {
  const at = blocks.findIndex((b) => b.type === "practice" || b.type === "explain_back");
  return at < 0 ? [...blocks, block] : blocks.toSpliced(at, 0, block);
};
/** What the learner added stays when the text around it is written again. */
export const withResourcesOf = (old: Step, next: Step): Step => {
  const has = sourcesUsedBy(next);
  const blocks = old.blocks
    .filter((b) => b.type === "resource" && !has.has(b.sourceId))
    .reduce<Block[]>(insertResource, next.blocks);
  return { ...next, blocks };
};

/** What the other lessons are written in, the most used first. */
export const codeLanguages = (p: Project, except: Id): string[] => {
  const lessons = new Map<string, number>();
  for (const { id } of plannedSteps(p)) {
    if (id === except) continue;
    const used = (p.written[id]?.step.blocks ?? []).flatMap((b) =>
      b.type === "visual" && b.visual.type === "code" && b.visual.language !== "text"
        ? [b.visual.language]
        : [],
    );
    for (const x of new Set(used)) lessons.set(x, (lessons.get(x) ?? 0) + 1);
  }
  return [...lessons].sort((a, b) => b[1] - a[1]).map(([x]) => x);
};

/** The words of a step, for a model that has to change it. */
export const stepAsText = (step: Step): string =>
  step.blocks
    .map((b): string => {
      switch (b.type) {
        case "text":
        case "warning":
          return b.body.replace(/\s*\[\[claim:\w+\]\]/g, "");
        case "predict":
          return `Question before reading: ${b.question}\nAnswer: ${b.reveal}`;
        case "worked_example":
          return `Example: ${b.problem}\n${b.parts.map((x) => `- ${x.text}`).join("\n")}`;
        case "practice":
          return `Task: ${b.exercise.prompt}`;
        case "explain_back":
          return `To explain: ${b.prompt}`;
        case "visual":
          return b.visual.type === "code"
            ? `Code, ${b.caption}\n${b.visual.source}`
            : `Drawing: ${b.caption}`;
        default:
          return "";
      }
    })
    .filter(Boolean)
    .join("\n\n");

type Tree = Record<string, unknown>;
const isTree = (x: unknown): x is Tree => typeof x === "object" && x !== null && !Array.isArray(x);
/**
 * A job works on the project as it was when it began. Meanwhile the learner may have changed other
 * parts. Both stay. If both changed the same thing, the learner wins.
 */
export const rebase = <T>(base: T, latest: T, result: T): T => {
  if (latest === base) return result;
  if (result === base) return latest;
  if (!isTree(base) || !isTree(latest) || !isTree(result)) return latest;
  const merged: Tree = {};
  for (const key of new Set([...Object.keys(latest), ...Object.keys(result)])) {
    const value = rebase(base[key], latest[key], result[key]);
    if (value !== undefined) merged[key] = value;
  }
  return merged as T;
};
