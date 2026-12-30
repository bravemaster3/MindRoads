import { z } from "zod";
import { canonicalJson, hashOf } from "./canonical.ts";
import { Hash, Id, Lang } from "./primitives.ts";
import { Source, Step } from "./step.ts";

export const LIMITS = {
  /** Bytes of the packed file. */
  packed: 1_000_000,
  /** Bytes of everything in it, unpacked. Far above what 1 MB of real text needs. */
  unpacked: 10_000_000,
  step: 200_000,
  image: 60_000,
  images: 5,
  steps: 200,
} as const;

const line = z.string().min(1).max(300);
const Link = z.strictObject({ from: Id, to: Id, kind: z.enum(["requires", "helps"]) });
export type Link = z.infer<typeof Link>;

/** Follows "requires" links. Returns true when a step would, in the end, require itself. */
export const hasCycle = (links: readonly Link[]): boolean => {
  const next = new Map<string, string[]>();
  const waiting = new Map<string, number>();
  for (const { from, to, kind } of links) {
    if (kind !== "requires") continue;
    next.set(from, [...(next.get(from) ?? []), to]);
    waiting.set(to, (waiting.get(to) ?? 0) + 1);
    waiting.set(from, waiting.get(from) ?? 0);
  }
  const free = [...waiting].filter(([, n]) => n === 0).map(([id]) => id);
  let seen = 0;
  for (let id = free.pop(); id !== undefined; id = free.pop()) {
    seen += 1;
    for (const to of next.get(id) ?? []) {
      const left = waiting.get(to)! - 1;
      waiting.set(to, left);
      if (left === 0) free.push(to);
    }
  }
  return seen !== waiting.size;
};

export const Roadmap = z
  .strictObject({
    formatVersion: z.literal(1),
    id: Id,
    title: z.string().min(1).max(160),
    summary: z.string().min(1).max(300),
    language: Lang,
    level: z.enum(["starter", "intermediate", "advanced"]),
    outcomes: z.array(line).max(20),
    assumedKnowledge: z.array(line).max(20),
    estimatedHours: z.number().positive().max(10_000),
    /** A key. The list of categories belongs to the hub (Phase 5). */
    category: z.string().regex(/^[a-z][a-z0-9_]{0,31}$/),
    tags: z
      .array(
        z.strictObject({
          qid: z
            .string()
            .regex(/^Q[1-9]\d{0,11}$/)
            .optional(),
          label: z.string().min(1).max(80),
        }),
      )
      .max(20),
    stages: z
      .array(z.strictObject({ id: Id, title: z.string().min(1).max(160), stepIds: z.array(Id) }))
      .min(1)
      .max(50),
    links: z.array(Link).max(1000),
    steps: z.record(Id, Hash),
    sources: z.record(Id, Hash),
    madeWith: z.strictObject({
      appVersion: z.string().max(60),
      model: z.string().max(120),
      provider: z.string().max(120),
      date: z.iso.datetime(),
    }),
    basedOn: z.strictObject({ roadmapId: Id, versionId: Hash }).optional(),
    licence: z.literal("CC-BY-SA-4.0"),
  })
  .superRefine((r, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    const placed = r.stages.flatMap((s) => s.stepIds);
    const steps = new Set(Object.keys(r.steps));
    if (steps.size === 0) fail("a roadmap needs at least one step");
    if (steps.size > LIMITS.steps) fail(`a roadmap has at most ${LIMITS.steps} steps`);
    if (new Set(r.stages.map((s) => s.id)).size !== r.stages.length) fail("stage ids must differ");
    if (new Set(placed).size !== placed.length) fail("a step may be in one stage only");
    if (placed.length !== steps.size || placed.some((id) => !steps.has(id)))
      fail("stages must hold every step exactly once");
    if (r.links.some((l) => !steps.has(l.from) || !steps.has(l.to)))
      fail("a link uses a step that does not exist");
    if (r.links.some((l) => l.from === l.to)) fail("a step cannot link to itself");
    if (new Set(r.links.map((l) => `${l.from} ${l.to}`)).size !== r.links.length)
      fail("two steps have at most one link in the same direction");
    if (hasCycle(r.links)) fail("steps cannot require each other in a circle");
  });
export type Roadmap = z.infer<typeof Roadmap>;

export const Version = z.strictObject({
  roadmapId: Id,
  parents: z.array(Hash).max(2),
  roadmap: Hash,
  message: z.string().min(1).max(500),
  author: Id,
  date: z.iso.datetime(),
});
export type Version = z.infer<typeof Version>;

export const roadmapJsonSchema = () => z.toJSONSchema(Roadmap, { target: "draft-2020-12" });

/** A roadmap with its steps and sources, before or after storage. */
export interface Content {
  roadmap: Roadmap;
  steps: Record<Id, Step>;
  sources: Record<Id, Source>;
}
/** The same, while editing: the hashes are not known yet. */
export type RoadmapDraft = Omit<Roadmap, "steps" | "sources">;

const bytes = (value: unknown) => new TextEncoder().encode(canonicalJson(value)).length;

/** What the schemas cannot see alone: hashes, sizes, and references between objects. */
export const contentProblems = async (content: Content): Promise<string[]> => {
  const { roadmap, steps, sources } = content;
  const problems: string[] = [];
  for (const kind of ["steps", "sources"] as const) {
    const objects: Record<string, Step | Source> = content[kind];
    const listed = Object.keys(roadmap[kind]);
    if (listed.length !== Object.keys(objects).length) problems.push(`${kind} are not all listed`);
    for (const id of listed) {
      const object = Object.hasOwn(objects, id) ? objects[id] : undefined;
      if (!object) problems.push(`${kind}: ${id} is missing`);
      else if (object.id !== id) problems.push(`${kind}: ${id} holds another id`);
      else if ((await hashOf(object)) !== roadmap[kind][id])
        problems.push(`${kind}: ${id} does not match its hash`);
    }
  }
  let images = 0;
  for (const step of Object.values(steps)) {
    if (bytes(step) > LIMITS.step) problems.push(`step ${step.id} is too large`);
    for (const id of sourcesUsedBy(step))
      if (!Object.hasOwn(sources, id))
        problems.push(`step ${step.id} uses a missing source: ${id}`);
    images += imagesIn(step);
  }
  if (images > LIMITS.images) problems.push(`more than ${LIMITS.images} embedded images`);
  return problems;
};

export const sourcesUsedBy = (step: Step): Set<Id> =>
  new Set([
    ...step.blocks.flatMap((b) => (b.type === "resource" ? [b.sourceId] : [])),
    ...step.claims.flatMap((c) => c.evidence.map((e) => e.sourceId)),
  ]);

const imagesIn = (step: Step) =>
  step.blocks
    .map((b) =>
      b.type === "visual"
        ? b.visual
        : b.type === "practice" && b.exercise.kind === "label_visual"
          ? b.exercise.data.visual
          : null,
    )
    .filter((v) => v?.type === "image" && v.from.kind === "embedded").length;

/** Adds the hashes and checks everything. Throws with every problem in the message. */
export const seal = async (
  draft: RoadmapDraft,
  steps: Record<Id, Step>,
  sources: Record<Id, Source>,
): Promise<Content> => {
  const hashes = async (objects: Record<Id, unknown>) =>
    Object.fromEntries(
      await Promise.all(Object.entries(objects).map(async ([id, o]) => [id, await hashOf(o)])),
    ) as Record<Id, Hash>;
  const parse = <T>(schema: z.ZodType<T>, objects: Record<Id, T>) =>
    Object.fromEntries(Object.entries(objects).map(([id, o]) => [id, schema.parse(o)]));
  const checkedSteps = parse(Step, steps);
  const checkedSources = parse(Source, sources);
  const content: Content = {
    roadmap: Roadmap.parse({
      ...draft,
      steps: await hashes(checkedSteps),
      sources: await hashes(checkedSources),
    }),
    steps: checkedSteps,
    sources: checkedSources,
  };
  const problems = await contentProblems(content);
  if (problems.length) throw new Error(problems.join("; "));
  return content;
};
