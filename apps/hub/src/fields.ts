import type { Block, Content, Step } from "@mindroads/format";

export type Part =
  | "title"
  | "goal"
  | "topic"
  | "text"
  | "question"
  | "answer"
  | "hint"
  | "option"
  | "explanation"
  | "caption";
export interface Field {
  /** Stays the same when blocks move, because it names them by their id. */
  key: string;
  part: Part;
  text: string;
}

/** Every text that a person can improve, and what it is. Drawings are changed in the app. */
const PARTS: Record<string, Part> = {
  body: "text",
  question: "question",
  reveal: "explanation",
  problem: "question",
  text: "text",
  caption: "caption",
  altText: "caption",
  prompt: "question",
  explanation: "explanation",
  hints: "hint",
  options: "option",
  items: "option",
  left: "option",
  right: "option",
  checklist: "text",
  accepted: "answer",
  successLooksLike: "answer",
  mustMention: "answer",
  brief: "text",
  why: "text",
};

type Visit = (path: string, part: Part, text: string) => string;
/** Goes through all texts of a block. What `visit` gives back takes their place. */
const walk = (value: unknown, path: string, part: Part | undefined, visit: Visit): unknown => {
  if (typeof value === "string") return part ? visit(path, part, value) : value;
  if (Array.isArray(value)) return value.map((x, i) => walk(x, `${path}.${i}`, part, visit));
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, x]) => [
      key,
      key === "visual" ? x : walk(x, `${path}.${key}`, PARTS[key], visit),
    ]),
  );
};
const mapStep = (step: Step, visit: Visit): Step => ({
  ...step,
  title: visit("title", "title", step.title),
  goal: visit("goal", "goal", step.goal),
  ...(step.topics
    ? {
        topics: step.topics.map((x) => ({
          ...x,
          detail: visit(`topic:${x.id}`, "topic", x.detail),
        })),
      }
    : {}),
  blocks: step.blocks.map((b) => walk(b, b.id, undefined, visit) as Block),
});

export const fieldsOf = (step: Step): Field[] => {
  const fields: Field[] = [];
  mapStep(step, (key, part, text) => {
    fields.push({ key, part, text });
    return text;
  });
  return fields;
};
/** Only texts that were there can change. Anything else in `texts` is ignored. */
export const withTexts = (step: Step, texts: (key: string) => string | undefined): Step =>
  mapStep(step, (key, _part, text) => {
    // A form turns every line end into two characters.
    const next = texts(key)?.replace(/\r\n?/g, "\n");
    return next === undefined ? text : next;
  });

export const stepsInOrder = (content: Content): Step[] =>
  content.roadmap.stages.flatMap((s) => s.stepIds.map((id) => content.steps[id]!));
