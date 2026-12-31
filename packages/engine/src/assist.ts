import { Step, claimsUsedIn, type Block, type Exercise, type Id } from "@mindroads/format";
import { replace } from "./improve.ts";
import { plannedSteps, type Project } from "./project.ts";
import { describeIssues, withoutLongDashes } from "./step-draft.ts";

/**
 * The learner's own assistant, such as Claude Code or Codex, reads finished lessons and proposes
 * small repairs. Nothing changes until the learner says yes. This stands beside the roadmap and is
 * never part of it, so it is not shared either.
 */
export interface Fix {
  id: Id;
  step: Id;
  /** Both have the same id and type. */
  before: Block;
  after: Block;
  reason: string;
  /** Could it teach something wrong, or is it only unclear? */
  weight: "wrong" | "unclear";
  state: "open" | "taken" | "left";
}
export interface Looked {
  /** What the assistant calls itself. Nobody can prove it. */
  by: string;
  at: string;
  note: string;
  /** The lesson as it was. When it changes in another way, nobody has checked it any more. */
  text: string;
}
export interface Check {
  version: 1;
  roadmap: Id;
  /** The learner asked for these. The assistant sees no others. */
  lessons: Id[];
  asked: string;
  open: boolean;
  fixes: Fix[];
  looked: Record<Id, Looked>;
  /** By lesson: what the learner wants changed there, such as the comment of a reader. */
  wanted?: Record<Id, string>;
}

export const newCheck = (
  roadmap: Id,
  lessons: Id[],
  before?: Check,
  asked = new Date().toISOString(),
  wanted?: Record<Id, string>,
): Check => ({
  version: 1,
  roadmap,
  lessons,
  asked,
  open: true,
  ...(wanted ? { wanted } : {}),
  // What was found and not decided stays. A lesson that is read again starts with no answer.
  fixes: (before?.fixes ?? []).filter((f) => f.state === "open"),
  looked: Object.fromEntries(
    Object.entries(before?.looked ?? {}).filter(([id]) => !lessons.includes(id)),
  ),
});
export const readCheck = (text: string): Check | null => {
  try {
    const saved = JSON.parse(text) as Check;
    return saved.version === 1 ? saved : null;
  } catch {
    return null;
  }
};

const stepOf = (p: Project, id: Id): Step | undefined => p.written[id]?.step;
/** A print of the words, to see whether a lesson is still the one that was read. */
const printOf = (step: Step) => JSON.stringify([step.title, step.blocks]);
export const isStillLooked = (check: Check | undefined, step: Step): Looked | null => {
  const looked = check?.looked[step.id];
  return looked?.text === printOf(step) ? looked : null;
};
export const lessonsLeft = (check: Check): Id[] =>
  check.open ? check.lessons.filter((id) => !check.looked[id]) : [];
export const openFixes = (check: Check | undefined, step?: Id): Fix[] =>
  (check?.fixes ?? []).filter((f) => f.state === "open" && (!step || f.step === step));

const sameBlock = (a: Block, b: Block) => JSON.stringify(a) === JSON.stringify(b);
const withBlock = (step: Step, block: Block): Step => {
  const blocks = step.blocks.map((b) => (b.id === block.id ? block : b));
  const used = claimsUsedIn(blocks);
  return { ...step, blocks, claims: step.claims.filter((c) => used.has(c.id)) };
};

export const MAX_FIXES = 20;
/** Checks a proposal as strictly as anything a model writes. Says in words what is wrong. */
export const propose = (
  check: Check,
  p: Project,
  given: { step: Id; block: unknown; reason: string; weight: Fix["weight"] },
  id: Id,
): { check: Check } | { problem: string } => {
  const step = stepOf(p, given.step);
  if (!step || !check.lessons.includes(given.step))
    return { problem: "This lesson is not part of the request." };
  const parsed = Step.shape.blocks.element.safeParse(withoutLongDashes(given.block));
  if (!parsed.success) return { problem: describeIssues(parsed.error).join("; ") };
  const after = parsed.data;
  const before = step.blocks.find((b) => b.id === after.id);
  if (!before) return { problem: "No block of this lesson has this id. Keep the id of the block." };
  if (before.type !== after.type) return { problem: "The type of a block cannot change." };
  if (sameBlock(before, after)) return { problem: "This block is the same as before." };
  if (after.type === "resource" && before.type === "resource" && after.sourceId !== before.sourceId)
    return { problem: "The source of a block cannot change." };
  const whole = Step.safeParse(withBlock(step, after));
  if (!whole.success) return { problem: describeIssues(whole.error).join("; ") };
  // A second thought about the same block takes the place of the first.
  const others = check.fixes.filter(
    (f) => !(f.state === "open" && f.step === step.id && f.before.id === after.id),
  );
  if (openFixes({ ...check, fixes: others }, step.id).length >= MAX_FIXES)
    return { problem: "This lesson has too many proposals already. Keep the important ones." };
  const { reason, weight } = given;
  const fix: Fix = { id, step: step.id, before, after, reason, weight, state: "open" };
  return { check: { ...check, fixes: [...others, fix] } };
};

export const markLooked = (
  check: Check,
  p: Project,
  id: Id,
  by: string,
  note: string,
  at = new Date().toISOString(),
): Check => {
  const step = stepOf(p, id);
  if (!step || !check.lessons.includes(id)) return check;
  const looked = { ...check.looked, [id]: { by, note, at, text: printOf(step) } };
  return { ...check, looked, open: check.lessons.some((x) => !looked[x]) };
};

/** The lesson changed since, so the proposal is about words that are gone. */
export const isOutdated = (p: Project, fix: Fix): boolean =>
  !stepOf(p, fix.step)?.blocks.some((b) => sameBlock(b, fix.before));

/** What the learner can still decide. */
export const waitingFixes = (check: Check | undefined, p: Project, step?: Id): Fix[] =>
  openFixes(check, step).filter((f) => !isOutdated(p, f));

/**
 * Takes proposals over. All of one lesson make one new version, and the one from before stays.
 * The rest of the lesson keeps every letter.
 */
export const takeFixes = (
  check: Check,
  p: Project,
  ids: readonly Id[],
): { check: Check; project: Project } => {
  let project = p;
  let looked = check.looked;
  const taken = new Set<Id>();
  for (const { id } of plannedSteps(p)) {
    const mine = check.fixes.filter(
      (f) => f.step === id && f.state === "open" && ids.includes(f.id) && !isOutdated(project, f),
    );
    const old = project.written[id];
    if (!old || mine.length === 0) continue;
    const step = mine.reduce((s, f) => withBlock(s, f.after), old.step);
    // Two that each fit alone may not fit together.
    if (!Step.safeParse(step).success) continue;
    const known = looked[id];
    if (known?.text === printOf(old.step))
      looked = { ...looked, [id]: { ...known, text: printOf(step) } };
    project = replace(project, id, { ...old, step });
    for (const f of mine) taken.add(f.id);
  }
  return {
    project,
    check: {
      ...check,
      looked,
      fixes: check.fixes.map((f) => (taken.has(f.id) ? { ...f, state: "taken" } : f)),
    },
  };
};
export const leaveFixes = (check: Check, ids: readonly Id[]): Check => ({
  ...check,
  fixes: check.fixes.map((f) =>
    f.state === "open" && ids.includes(f.id) ? { ...f, state: "left" } : f,
  ),
});

const answerOf = (e: Exercise): string[] => {
  switch (e.kind) {
    case "choice":
      return e.data.options.map((o, i) => `${e.answer.correct.includes(i) ? "✓" : "✗"} ${o}`);
    case "short_answer":
      return [`✓ ${e.answer.accepted.join(" / ")}`];
    case "numeric":
      return [`✓ ${e.answer.value} ${e.data.unit} (± ${e.answer.tolerance})`];
    case "order":
      return e.answer.order.map((at, i) => `${i + 1}. ${e.data.items[at]}`);
    case "match":
      return e.answer.pairs.map(([l, r]) => `${e.data.left[l]} = ${e.data.right[r]}`);
    case "label_visual":
      return [...linesOfTree(e.data.visual), ...e.answer.labels.map((x) => `✓ ${x}`)];
    case "do_it_offline":
      return [...e.data.checklist, e.answer.successLooksLike];
  }
};
type Tree = Record<string, unknown>;
const linesOfTree = (value: unknown): string[] => {
  const names = new Map<string, string>();
  const visit = (x: unknown, key: string): string[] => {
    if (Array.isArray(x)) {
      // A row of a table is one line.
      if (x.length && x.every((y) => typeof y === "string" || typeof y === "number"))
        return [x.join(" | ")];
      return x.flatMap((y) => visit(y, key));
    }
    if (typeof x === "object" && x !== null) {
      const { key: name, label, from, to, ...rest } = x as Tree;
      if (typeof from === "string" && typeof to === "string")
        return [
          `${names.get(from) ?? from} → ${names.get(to) ?? to}${typeof label === "string" && label ? `: ${label}` : ""}`,
        ];
      if (typeof name === "string" && typeof label === "string") names.set(name, label);
      const own = typeof label === "string" ? [label] : [];
      return [...own, ...Object.entries(rest).flatMap(([k, y]) => visit(y, k))];
    }
    if (key === "type" || key === "direction" || key === "svg" || x === "" || x == null) return [];
    if (typeof x === "string") return x.split("\n").filter((line) => line.trim());
    return [`${key}: ${JSON.stringify(x)}`];
  };
  return visit(value, "");
};
/** What a block says, line by line, so that two versions can be compared by eye. */
export const linesOf = (block: Block): string[] => {
  const lines = ((): string[] => {
    if (block.type === "practice") {
      const { exercise: e } = block;
      return [e.prompt, ...answerOf(e), e.explanation, ...e.hints];
    }
    if (block.type === "visual")
      return [...linesOfTree(block.visual), block.caption, block.altText];
    const { id: _, type: __, ...rest } = block;
    if (block.type === "worked_example") return [block.problem, ...block.parts.map((x) => x.text)];
    return Object.entries(rest).flatMap(([k, v]) =>
      k === "sourceId" ? [] : Array.isArray(v) ? (v as string[]) : String(v).split("\n"),
    );
  })();
  return lines
    .map((x) =>
      x
        .replace(/\s*\[\[claim:\w+\]\]/g, "")
        .replaceAll("**", "")
        .trim(),
    )
    .filter(Boolean);
};
/** Only the lines that differ. */
export const changesIn = ({ before, after }: Pick<Fix, "before" | "after">) => {
  const without = (from: string[], other: string[]) => {
    const left = [...other];
    return from.filter((line) => {
      const at = left.indexOf(line);
      if (at >= 0) left.splice(at, 1);
      return at < 0;
    });
  };
  const [a, b] = [linesOf(before), linesOf(after)];
  return { gone: without(a, b), came: without(b, a) };
};
