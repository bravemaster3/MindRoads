import { newId, type Id } from "./primitives.ts";
import { seal, type Content, type RoadmapDraft } from "./roadmap.ts";
import type { Block, Source, Step } from "./step.ts";

/** Small valid content for tests. Not exported from the package. */
export const textBlock = (body: string, id = newId()): Block => ({ id, type: "text", body });
export const makeStep = (title: string, blocks: Block[] = [textBlock(`About ${title}`)]): Step => ({
  id: newId(),
  title,
  goal: `Explain ${title}`,
  minutes: 10,
  blocks,
  claims: [],
});
export const makeSource = (): Source => ({
  id: newId(),
  url: "https://example.org/page",
  title: "A page",
  kind: "other",
  accessed: "2026-12-23T10:00:00Z",
});
export const makeContent = (stages: Step[][], sources: Source[] = []): Promise<Content> => {
  const draft: RoadmapDraft = {
    formatVersion: 1,
    id: newId(),
    title: "A roadmap",
    summary: "A short summary.",
    language: "en",
    level: "starter",
    outcomes: ["First", "Second"],
    assumedKnowledge: [],
    estimatedHours: 2,
    category: "science",
    tags: [],
    stages: stages.map((steps, i) => ({
      id: newId(),
      title: `Stage ${i + 1}`,
      stepIds: steps.map((s) => s.id),
    })),
    links: [],
    madeWith: { appVersion: "0", model: "", provider: "", date: "2026-12-23T10:00:00Z" },
    licence: "CC-BY-SA-4.0",
  };
  return seal(
    draft,
    Object.fromEntries(stages.flat().map((s) => [s.id, s])),
    Object.fromEntries(sources.map((s) => [s.id, s])),
  );
};

/** Changes a copy and seals it again. */
export const edit = (
  content: Content,
  change: (c: {
    roadmap: RoadmapDraft;
    steps: Record<Id, Step>;
    sources: Record<Id, Source>;
  }) => void,
): Promise<Content> => {
  const { steps: _s, sources: _q, ...roadmap } = structuredClone(content.roadmap);
  const copy = {
    roadmap,
    steps: structuredClone(content.steps),
    sources: structuredClone(content.sources),
  };
  change(copy);
  return seal(copy.roadmap, copy.steps, copy.sources);
};
