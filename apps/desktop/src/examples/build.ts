import {
  seal,
  type Block,
  type Claim,
  type Content,
  type Exercise,
  type Id,
  type Roadmap,
  type Source,
  type Step,
  type Visual,
} from "@mindroads/format";

/** A stable id from a name, so building an example twice gives the same content and hash. */
const idOf = (name: string): Id => {
  const letters = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  let id = "";
  for (let round = 0; id.length < 25; round += 1) {
    // FNV-1a. Nothing secret depends on it.
    let hash = 0x811c9dc5;
    for (const c of `${round} ${name}`) hash = Math.imul(hash ^ c.codePointAt(0)!, 0x01000193);
    for (let i = 0; i < 5; i += 1) id += letters[(hash >>> (i * 5 + 4)) & 31];
  }
  return `0${id}`;
};

type WithoutId<T> = T extends unknown ? Omit<T, "id"> : never;
export type BlockText = WithoutId<Block>;
export const text = (body: string): BlockText => ({ type: "text", body });
export const predict = (question: string, reveal: string): BlockText => ({
  type: "predict",
  question,
  reveal,
});
export const visual = (spec: Visual, caption: string, altText: string): BlockText => ({
  type: "visual",
  visual: spec,
  caption,
  altText,
});
export const practice = (exercise: Exercise): BlockText => ({ type: "practice", exercise });
export const explain = (prompt: string, ...mustMention: string[]): BlockText => ({
  type: "explain_back",
  prompt,
  mustMention,
});

interface StepText {
  key: string;
  title: string;
  goal: string;
  minutes: number;
  /** Keys of the steps to know first. Without it: the step before. */
  needs?: string[];
  /** Label to short explanation: the branches on the map. */
  topics: Record<string, string>;
  blocks: BlockText[];
  /** Name of the source and the exact words, or null when nothing was looked up. */
  claims?: Record<string, [fact: string, evidence: [source: string, quote: string] | null]>;
}
interface RoadmapText extends Pick<
  Roadmap,
  "title" | "summary" | "level" | "outcomes" | "assumedKnowledge" | "estimatedHours" | "category"
> {
  slug: string;
  tags: string[];
  stages: { title: string; steps: StepText[] }[];
  /** Name to title and address. */
  sources: Record<string, [title: string, url: string]>;
}

export const build = (r: RoadmapText): Promise<Content> => {
  const id = (...names: string[]) => idOf([r.slug, ...names].join("/"));
  const steps = r.stages.flatMap((s) => s.steps);
  const makeStep = (s: StepText): Step => {
    const claims: Claim[] = Object.entries(s.claims ?? {}).map(([name, [fact, evidence]]) => ({
      id: id(s.key, "claim", name),
      text: fact,
      // "supported" needs the judge of Phase 2. A matched quote alone is only part of it.
      status: evidence ? "partly_supported" : "unsourced",
      evidence: evidence
        ? [{ sourceId: id("source", evidence[0]), quote: evidence[1], matched: "exact" }]
        : [],
    }));
    const blocks = JSON.parse(
      JSON.stringify(s.blocks).replace(
        /\[\[claim:(\w+)\]\]/g,
        (_, name: string) => `[[claim:${id(s.key, "claim", name)}]]`,
      ),
    ) as BlockText[];
    return {
      id: id(s.key),
      title: s.title,
      goal: s.goal,
      minutes: s.minutes,
      topics: Object.entries(s.topics).map(([label, detail]) => ({
        id: id(s.key, "topic", label),
        label,
        detail,
      })),
      blocks: blocks.map((b, i) => {
        const named = b.type === "resource" ? { ...b, sourceId: id("source", b.sourceId) } : b;
        return { ...named, id: id(s.key, "block", String(i)) };
      }),
      claims,
    };
  };
  const sources = Object.entries(r.sources).map(([name, [title, url]]): Source => ({
    id: id("source", name),
    url,
    title,
    publisher: "Wikipedia",
    licence: "CC BY-SA 4.0",
    kind: "encyclopedia",
    accessed: "2026-12-23T00:00:00Z",
  }));
  return seal(
    {
      formatVersion: 1,
      id: id("roadmap"),
      title: r.title,
      summary: r.summary,
      language: "en",
      level: r.level,
      outcomes: r.outcomes,
      assumedKnowledge: r.assumedKnowledge,
      estimatedHours: r.estimatedHours,
      category: r.category,
      tags: r.tags.map((label) => ({ label })),
      stages: r.stages.map((s, i) => ({
        id: id("stage", String(i)),
        title: s.title,
        stepIds: s.steps.map((step) => id(step.key)),
      })),
      links: steps.flatMap((s, i) =>
        (s.needs ?? steps.slice(Math.max(0, i - 1), i).map((before) => before.key)).map((key) => ({
          from: id(key),
          to: id(s.key),
          kind: "requires" as const,
        })),
      ),
      madeWith: { appVersion: "0", model: "", provider: "", date: "2026-12-23T00:00:00Z" },
      licence: "CC-BY-SA-4.0",
    },
    Object.fromEntries(steps.map(makeStep).map((s) => [s.id, s])),
    Object.fromEntries(sources.map((s) => [s.id, s])),
  );
};
