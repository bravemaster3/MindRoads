import { sameContent } from "./canonical.ts";
import { movedIds } from "./list.ts";
import type { Id } from "./primitives.ts";
import type { Content, Roadmap } from "./roadmap.ts";
import type { Block, Claim, Source, Step } from "./step.ts";

/** What changed between two versions, per step and per block (SPEC 9.2). */
export type Change<T> =
  | { kind: "added"; id: Id; after: T }
  | { kind: "removed"; id: Id; before: T }
  /** `edited` is false when the item only changed place. */
  | { kind: "changed"; id: Id; before: T; after: T; edited: boolean; moved: boolean };
export type StepChange = Change<Step> & { blocks: Change<Block>[]; claims: Change<Claim>[] };
export interface Comparison {
  /** Fields of the roadmap itself, such as the title, stages and links. */
  fields: { field: keyof Roadmap; before: unknown; after: unknown }[];
  steps: StepChange[];
  sources: Change<Source>[];
}

const compareLists = <T extends { id: Id }>(
  before: readonly T[],
  after: readonly T[],
  alsoMoved: (id: Id) => boolean = () => false,
): Change<T>[] => {
  const old = new Map(before.map((x) => [x.id, x]));
  const now = new Set(after.map((x) => x.id));
  const moved = movedIds([...old.keys()], [...now]);
  const changes: Change<T>[] = [];
  for (const x of after) {
    const previous = old.get(x.id);
    if (!previous) {
      changes.push({ kind: "added", id: x.id, after: x });
      continue;
    }
    const edited = !sameContent(previous, x);
    const hasMoved = moved.has(x.id) || alsoMoved(x.id);
    if (edited || hasMoved)
      changes.push({
        kind: "changed",
        id: x.id,
        before: previous,
        after: x,
        edited,
        moved: hasMoved,
      });
  }
  for (const x of before)
    if (!now.has(x.id)) changes.push({ kind: "removed", id: x.id, before: x });
  return changes;
};

const inOrder = (c: Content) =>
  c.roadmap.stages.flatMap((s) => s.stepIds.map((id) => c.steps[id]!));
const byId = (sources: Record<Id, Source>) =>
  Object.values(sources).sort((a, b) => (a.id < b.id ? -1 : 1));
const stageOf = (c: Content) =>
  new Map(c.roadmap.stages.flatMap((s) => s.stepIds.map((id) => [id, s.id] as const)));

export const compare = (before: Content, after: Content): Comparison => {
  const [oldStage, newStage] = [stageOf(before), stageOf(after)];
  const names = new Set([...Object.keys(before.roadmap), ...Object.keys(after.roadmap)]);
  // Steps and sources are lists of hashes. They are compared by content below.
  names.delete("steps");
  names.delete("sources");
  return {
    fields: ([...names] as (keyof Roadmap)[])
      .filter((field) => !sameContent(before.roadmap[field], after.roadmap[field]))
      .map((field) => ({
        field,
        before: before.roadmap[field],
        after: after.roadmap[field],
      })),
    steps: compareLists(
      inOrder(before),
      inOrder(after),
      (id) => oldStage.get(id) !== newStage.get(id),
    ).map((change) => {
      const both = change.kind === "changed" && change.edited;
      return {
        ...change,
        blocks: both ? compareLists(change.before.blocks, change.after.blocks) : [],
        claims: both ? compareLists(change.before.claims, change.after.claims) : [],
      };
    }),
    sources: compareLists(byId(before.sources), byId(after.sources)),
  };
};

export interface WordRun {
  kind: "same" | "added" | "removed";
  text: string;
}
/** Above this many comparisons the whole middle part counts as replaced. */
const MAX_CELLS = 4_000_000;

/** Word level highlights. Joining "same" and "removed" gives the old text, "same" and "added" the new. */
export const compareWords = (before: string, after: string, locale = "und"): WordRun[] => {
  const segmenter = new Intl.Segmenter(locale, { granularity: "word" });
  const split = (text: string) => Array.from(segmenter.segment(text), (s) => s.segment);
  const [a, b] = [split(before), split(after)];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let end = 0;
  while (
    end < a.length - start &&
    end < b.length - start &&
    a[a.length - 1 - end] === b[b.length - 1 - end]
  )
    end += 1;
  const runs: WordRun[] = [];
  const push = (kind: WordRun["kind"], text: string) => {
    if (!text) return;
    const last = runs.at(-1);
    if (last?.kind === kind) last.text += text;
    else runs.push({ kind, text });
  };
  push("same", a.slice(0, start).join(""));
  const [x, y] = [a.slice(start, a.length - end), b.slice(start, b.length - end)];
  if (x.length * y.length > MAX_CELLS) {
    push("removed", x.join(""));
    push("added", y.join(""));
  } else {
    const width = y.length + 1;
    const common = new Uint32Array((x.length + 1) * width);
    for (let i = x.length - 1; i >= 0; i -= 1)
      for (let j = y.length - 1; j >= 0; j -= 1)
        common[i * width + j] =
          x[i] === y[j]
            ? common[(i + 1) * width + j + 1]! + 1
            : Math.max(common[(i + 1) * width + j]!, common[i * width + j + 1]!);
    let [i, j] = [0, 0];
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) {
        push("same", x[i]!);
        i += 1;
        j += 1;
      } else if (
        j >= y.length ||
        (i < x.length && common[(i + 1) * width + j]! >= common[i * width + j + 1]!)
      )
        push("removed", x[i++]!);
      else push("added", y[j++]!);
    }
  }
  push("same", a.slice(a.length - end).join(""));
  return runs;
};
