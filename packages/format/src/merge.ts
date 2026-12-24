import { sameContent } from "./canonical.ts";
import { mergeOrder } from "./list.ts";
import type { Id } from "./primitives.ts";
import {
  hasCycle,
  seal,
  sourcesUsedBy,
  type Content,
  type Link,
  type Roadmap,
  type RoadmapDraft,
} from "./roadmap.ts";
import {
  claimsUsedIn,
  type Block,
  type Claim,
  type Source,
  type Step,
  type Topic,
} from "./step.ts";

/**
 * Both sides changed the same thing in different ways. `undefined` means the item is not there on
 * that side. The keeper decides (SPEC 9.2).
 */
export interface Clash {
  /** Where it is: names and ids from the outside in, for example ["steps", id, "blocks", id]. */
  path: string[];
  base: unknown;
  ours: unknown;
  theirs: unknown;
}
export type Choice = "ours" | "theirs";
/** Returns nothing when the keeper has not decided yet. */
export type Choose = (clash: Clash) => Choice | undefined;

export interface Combined {
  content: Content;
  /** Clashes without a choice. The content then holds our side, or the side that kept the item. */
  open: Clash[];
}

type ById<T> = Map<string, T>;
const byId = <T extends { id: Id }>(items: readonly T[]): ById<T> =>
  new Map(items.map((x) => [x.id, x]));

const withTopics = (topics: Topic[] | undefined) => (topics?.length ? { topics } : {});

/**
 * Three way merge by step id and block id. Changes to different blocks combine by themselves.
 * Nothing disappears silently: if one side removed what the other edited, it stays and is a clash.
 */
export const combine = async (
  base: Content,
  ours: Content,
  theirs: Content,
  choose: Choose = () => undefined,
): Promise<Combined> => {
  const open: Clash[] = [];

  const decide = <T>(path: string[], b: T, o: T, t: T): T => {
    if (sameContent(o, t) || sameContent(b, t)) return o;
    if (sameContent(b, o)) return t;
    const clash = { path, base: b, ours: o, theirs: t };
    const choice = choose(clash);
    if (choice === "theirs") return t;
    if (choice === "ours") return o;
    open.push(clash);
    return o ?? t;
  };
  const decideOrder = (
    path: string[],
    b: readonly string[],
    o: readonly string[],
    t: readonly string[],
    kept: (id: string) => boolean,
  ) => {
    const { order, bothMoved } = mergeOrder(b, o, t, kept);
    if (!bothMoved) return order;
    const clash = { path: [...path, "order"], base: b, ours: o, theirs: t };
    const choice = choose(clash);
    if (!choice) open.push(clash);
    return choice === "theirs" ? mergeOrder(b, t, o, kept).order : order;
  };

  /** Every item by itself, then the order. `whole` merges items that all three sides have. */
  const mergeItems = <T>(
    path: string[],
    [b, o, t]: [ById<T>, ById<T>, ById<T>],
    whole?: (path: string[], b: T, o: T, t: T) => T,
  ): ById<T> => {
    const result: ById<T> = new Map();
    for (const id of new Set([...b.keys(), ...o.keys(), ...t.keys()])) {
      const [x, y, z] = [b.get(id), o.get(id), t.get(id)];
      const value =
        whole && x !== undefined && y !== undefined && z !== undefined
          ? whole([...path, id], x, y, z)
          : decide([...path, id], x, y, z);
      if (value !== undefined) result.set(id, value);
    }
    return result;
  };
  const mergeList = <T>(path: string[], lists: [T[], T[], T[]], key: (x: T) => string): T[] => {
    const maps = lists.map((l) => new Map(l.map((x) => [key(x), x])));
    // A list with repeated items has no usable keys, so it is one value.
    if (maps.some((m, i) => m.size !== lists[i]!.length)) return decide(path, ...lists);
    const [b, o, t] = maps as [ById<T>, ById<T>, ById<T>];
    const items = mergeItems(path, [b, o, t]);
    const kept = (id: string) => items.has(id);
    return decideOrder(path, [...b.keys()], [...o.keys()], [...t.keys()], kept).map((id) =>
      items.get(id)!,
    );
  };
  const id = (x: { id: Id }) => x.id;

  const mergeStep = (path: string[], b: Step, o: Step, t: Step): Step => {
    if (sameContent(o, t) || sameContent(b, t)) return o;
    if (sameContent(b, o)) return t;
    let blocks = mergeList<Block>([...path, "blocks"], [b.blocks, o.blocks, t.blocks], id);
    // Each side removed the blocks that the other one kept.
    if (blocks.length === 0) blocks = decide([...path, "blocks"], b.blocks, o.blocks, t.blocks);
    const claims = mergeList<Claim>([...path, "claims"], [b.claims, o.claims, t.claims], id);
    // A block that stays keeps the claims it refers to.
    const have = new Set(claims.map(id));
    for (const ref of claimsUsedIn(blocks))
      if (!have.has(ref)) {
        const lost = [o, t, b].flatMap((s) => s.claims).find((c) => c.id === ref);
        if (lost) claims.push(lost);
      }
    const topics = mergeList<Topic>(
      [...path, "topics"],
      [b.topics ?? [], o.topics ?? [], t.topics ?? []],
      id,
    );
    return {
      id: o.id,
      title: decide([...path, "title"], b.title, o.title, t.title),
      goal: decide([...path, "goal"], b.goal, o.goal, t.goal),
      minutes: decide([...path, "minutes"], b.minutes, o.minutes, t.minutes),
      // Two sides can add more than a step may hold. Then it is one decision.
      ...withTopics(
        topics.length > 10 ? decide([...path, "topics"], b.topics, o.topics, t.topics) : topics,
      ),
      blocks,
      claims,
    };
  };

  const [rb, ro, rt] = [base.roadmap, ours.roadmap, theirs.roadmap];
  const maps = <T>(pickFrom: (c: Content) => Record<Id, T>): [ById<T>, ById<T>, ById<T>] => [
    new Map(Object.entries(pickFrom(base))),
    new Map(Object.entries(pickFrom(ours))),
    new Map(Object.entries(pickFrom(theirs))),
  ];

  let steps = mergeItems<Step>(
    ["steps"],
    maps((c) => c.steps),
    mergeStep,
  );
  if (steps.size === 0)
    steps = new Map(Object.entries(decide(["steps"], base.steps, ours.steps, theirs.steps)));

  const sources = mergeItems<Source>(
    ["sources"],
    maps((c) => c.sources),
  );
  for (const step of steps.values())
    for (const ref of sourcesUsedBy(step))
      if (!sources.has(ref)) sources.set(ref, (ours.sources[ref] ?? theirs.sources[ref])!);

  // First the stage of each step, then the order inside each stage.
  const stageOf = (r: Roadmap) =>
    new Map(r.stages.flatMap((s) => s.stepIds.map((step) => [step, s.id] as const)));
  const [sb, so, st] = [stageOf(rb), stageOf(ro), stageOf(rt)];
  const place = new Map<string, string>();
  for (const step of steps.keys()) {
    const [b, o, t] = [sb.get(step), so.get(step), st.get(step)];
    // Where the step is gone on one side, only the other side can say where it belongs.
    place.set(step, o && t ? decide(["steps", step, "stage"], b ?? o, o, t) : (o ?? t ?? b)!);
  }
  const [tb, to, tt] = [byId(rb.stages), byId(ro.stages), byId(rt.stages)];
  const stageIds = decideOrder(
    ["stages"],
    [...tb.keys()],
    [...to.keys()],
    [...tt.keys()],
    // A stage goes when one side removed it and nothing is left in it.
    (stage) =>
      [...place.values()].includes(stage) ||
      (tb.has(stage) ? to.has(stage) && tt.has(stage) : to.has(stage) || tt.has(stage)),
  );
  const stages = (stageIds.length ? stageIds : [...to.keys()]).map((stage) => {
    const [b, o, t] = [tb.get(stage), to.get(stage), tt.get(stage)];
    return {
      id: stage,
      title:
        o && t
          ? decide(["stages", stage, "title"], b?.title, o.title, t.title)!
          : (o ?? t ?? b)!.title,
      stepIds: decideOrder(
        ["stages", stage],
        b?.stepIds ?? [],
        o?.stepIds ?? [],
        t?.stepIds ?? [],
        (step) => place.get(step) === stage,
      ),
    };
  });

  const linkKey = (l: Link) => `${l.from} ${l.to}`;
  let links = mergeList<Link>(["links"], [rb.links, ro.links, rt.links], linkKey).filter(
    (l) => steps.has(l.from) && steps.has(l.to),
  );
  // Two harmless changes can form a circle together.
  if (hasCycle(links)) {
    const mine = decide<Link[]>(["links"], rb.links, ro.links, rt.links).filter(
      (l) => steps.has(l.from) && steps.has(l.to),
    );
    const known = new Set(mine.map(linkKey));
    const result = [...mine];
    for (const l of links) if (!known.has(linkKey(l)) && !hasCycle([...result, l])) result.push(l);
    links = result;
  }

  const field = <K extends keyof Roadmap>(name: K): Roadmap[K] =>
    decide<Roadmap[K]>([name], rb[name], ro[name], rt[name]);
  const text = (x: string) => x;
  const basedOn = field("basedOn");
  const draft: RoadmapDraft = {
    formatVersion: 1,
    id: ro.id,
    title: field("title"),
    summary: field("summary"),
    language: field("language"),
    level: field("level"),
    outcomes: mergeList(["outcomes"], [rb.outcomes, ro.outcomes, rt.outcomes], text),
    assumedKnowledge: mergeList(
      ["assumedKnowledge"],
      [rb.assumedKnowledge, ro.assumedKnowledge, rt.assumedKnowledge],
      text,
    ),
    estimatedHours: field("estimatedHours"),
    category: field("category"),
    tags: mergeList(["tags"], [rb.tags, ro.tags, rt.tags], (tag) => tag.label),
    stages,
    links,
    // Not a decision for a person: the newer one describes the combined version best.
    madeWith: sameContent(rb.madeWith, rt.madeWith)
      ? ro.madeWith
      : sameContent(rb.madeWith, ro.madeWith) || rt.madeWith.date > ro.madeWith.date
        ? rt.madeWith
        : ro.madeWith,
    ...(basedOn ? { basedOn } : {}),
    licence: "CC-BY-SA-4.0",
  };
  return {
    content: await seal(draft, Object.fromEntries(steps), Object.fromEntries(sources)),
    open,
  };
};
