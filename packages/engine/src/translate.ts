import {
  Block,
  Inline,
  type Content,
  type Exercise,
  type Id,
  type Step,
  type Visual,
} from "@mindroads/format";
import { UnusableAnswerError } from "@mindroads/host";
import { z } from "zod";
import { languageName, slidIntoEnglish } from "./own-language.ts";
import type { Project } from "./project.ts";
import type { Services } from "./run.ts";
import { describeIssues, jsonSchemaOf, stuckText, withoutLongDashes } from "./step-draft.ts";
import { TRANSLATE_VERSION, translateMessages } from "./translate.prompt.ts";

/**
 * A roadmap in another language is a layer beside it, and never a copy: each text of the original
 * with its translation. A text that changes is no longer found, and only that one is made again.
 */
export interface Translation {
  version: 1;
  roadmap: Id;
  /** BCP 47. */
  language: string;
  texts: Record<string, string>;
  /** Texts that the model could not translate. They stay as they are. */
  kept: string[];
  model: string;
  prompt: string;
}
export const newTranslation = (roadmap: Id, language: string): Translation => ({
  version: 1,
  roadmap,
  language,
  texts: {},
  kept: [],
  model: "",
  prompt: TRANSLATE_VERSION,
});

/** Gets every text that a learner reads, with the most characters it may have. */
type Change = (text: string, max?: number) => string;

const unescaped = (text: string) =>
  text.replace(
    /&(amp|lt|gt|quot|apos);/g,
    (_, name: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" })[name]!,
  );
const escaped = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const LABEL = 120;
const DETAIL = 600;
const visualIn = (v: Visual, say: Change): Visual => {
  const label = (text: string) => say(text, LABEL);
  const opens = <T extends { label: string; detail?: string | undefined }>(node: T): T => ({
    ...node,
    label: label(node.label),
    ...(node.detail === undefined ? {} : { detail: say(node.detail, DETAIL) }),
  });
  const named = <T extends { label: string }>(x: T): T => ({ ...x, label: label(x.label) });
  switch (v.type) {
    case "concept_map":
    case "flow":
      return {
        ...v,
        nodes: v.nodes.map(opens),
        edges: v.edges.map((e) => (e.label === undefined ? e : { ...e, label: label(e.label) })),
      };
    case "mindmap":
      return { ...v, nodes: v.nodes.map(opens) };
    case "sequence":
      return { ...v, actors: v.actors.map(named), messages: v.messages.map(named) };
    case "timeline":
      return {
        ...v,
        events: v.events.map((e) => ({
          ...e,
          when: label(e.when),
          title: label(e.title),
          ...(e.detail === undefined ? {} : { detail: say(e.detail) }),
        })),
      };
    case "chart":
      return {
        ...v,
        xLabel: label(v.xLabel),
        yLabel: label(v.yLabel),
        points: v.points.map((p) => (typeof p.x === "string" ? { ...p, x: label(p.x) } : p)),
      };
    case "plot":
      return {
        ...v,
        xLabel: label(v.xLabel),
        yLabel: label(v.yLabel),
        curves: v.curves.map(named),
        sliders: v.sliders.map(named),
      };
    case "geometry":
      return { ...v, points: v.points.map(named) };
    case "map":
      return { ...v, places: v.places.map(named) };
    case "compare_table":
      return {
        ...v,
        columns: v.columns.map(label),
        rows: v.rows.map((row) => row.map((cell) => say(cell))),
      };
    case "illustration":
      return {
        ...v,
        // Only text stands between two tags. A label has little room beside its shape.
        svg: v.svg.replace(/>([^<>]*\p{L}[^<>]*)</gu, (_, text: string) => {
          const plain = unescaped(text);
          return `>${escaped(say(plain, plain.length * 2 + 10))}<`;
        }),
      };
    // Code, formulas, music, molecules and instruments are the same in every language.
    default:
      return v;
  }
};

const exerciseIn = (e: Exercise, say: Change): Exercise => {
  const all = (texts: string[]) => texts.map((x) => say(x));
  const common = {
    prompt: say(e.prompt),
    hints: all(e.hints),
    explanation: say(e.explanation),
  };
  switch (e.kind) {
    case "choice":
      return { ...e, ...common, data: { options: all(e.data.options) } };
    case "short_answer":
      return {
        ...e,
        ...common,
        // The word of the original is right too.
        answer: { accepted: [...new Set([...all(e.answer.accepted), ...e.answer.accepted])] },
      };
    case "numeric":
      return { ...e, ...common };
    case "order":
      return { ...e, ...common, data: { items: all(e.data.items) } };
    case "match":
      return { ...e, ...common, data: { left: all(e.data.left), right: all(e.data.right) } };
    case "label_visual":
      return {
        ...e,
        ...common,
        data: { visual: visualIn(e.data.visual, say), slots: all(e.data.slots) },
        answer: { labels: all(e.answer.labels) },
      };
    case "do_it_offline":
      return {
        ...e,
        ...common,
        data: { checklist: all(e.data.checklist) },
        answer: { successLooksLike: say(e.answer.successLooksLike) },
      };
  }
};

const blockIn = (b: Block, say: Change): Block => {
  switch (b.type) {
    case "text":
    case "warning":
      return { ...b, body: say(b.body) };
    case "predict":
      return { ...b, question: say(b.question), reveal: say(b.reveal) };
    case "worked_example":
      return {
        ...b,
        problem: say(b.problem),
        parts: b.parts.map((x) => ({ ...x, text: say(x.text) })),
      };
    case "visual":
      return {
        ...b,
        visual: visualIn(b.visual, say),
        caption: say(b.caption),
        altText: say(b.altText),
      };
    case "practice":
      return { ...b, exercise: exerciseIn(b.exercise, say) };
    case "explain_back":
      return { ...b, prompt: say(b.prompt), mustMention: b.mustMention.map((x) => say(x)) };
    case "project":
      return { ...b, brief: say(b.brief), checklist: b.checklist.map((x) => say(x)) };
    case "resource":
      return { ...b, why: say(b.why) };
  }
};

const TITLE = 160;
type Named = Pick<Step, "title" | "goal" | "topics">;
/** What the map shows of a step. */
const namedIn = <T extends Named>(step: T, say: Change): T => ({
  ...step,
  title: say(step.title, TITLE),
  goal: say(step.goal),
  ...(step.topics
    ? {
        topics: step.topics.map((x) => ({
          ...x,
          label: say(x.label, 60),
          detail: say(x.detail, DETAIL),
        })),
      }
    : {}),
});
const stepIn = (step: Step, say: Change): Step => ({
  ...namedIn(step, say),
  blocks: step.blocks.map((b) => {
    const changed = blockIn(b, say);
    // Two answers may have got the same words. Then this question stays as it was.
    return changed === b || Block.safeParse(changed).success ? changed : b;
  }),
  claims: step.claims.map((c) => ({ ...c, text: say(c.text) })),
});

/** Codes, formulas, the marks of facts and addresses. No model gets to change them. */
const PROTECTED =
  /`[^`]+`|\$\$[\s\S]+?\$\$|\$(?!\s)[^$\n]*[^\s$]\$(?!\d)|\[\[claim:[^\]]+\]\]|(?<=\]\()[^)\s]+(?=\))/g;
export const protect = (text: string): { text: string; parts: string[] } => {
  const parts: string[] = [];
  return { text: text.replace(PROTECTED, (x) => `{{${parts.push(x)}}}`), parts };
};
/** Numbers, single letters and pure code are the same everywhere. */
const hasWords = (text: string) => /\p{L}{2,}/u.test(protect(text).text);

export type Wanted = Map<string, number>;
const collect = (walk: (say: Change) => unknown): Wanted => {
  const wanted: Wanted = new Map();
  walk((text, max = Infinity) => {
    if (hasWords(text)) wanted.set(text, Math.min(max, wanted.get(text) ?? Infinity));
    return text;
  });
  return wanted;
};
export const textsOfStep = (step: Step): Wanted => collect((say) => stepIn(step, say));

/** The names on the map, of a roadmap that is ready or of one that is being made. */
export interface Outline {
  title: string;
  summary: string;
  outcomes: string[];
  stages: { title: string }[];
  steps: Named[];
}
export const outlineOf = ({ roadmap, steps }: Content): Outline => ({
  ...roadmap,
  steps: roadmap.stages.flatMap((s) => s.stepIds.map((id) => steps[id]!)),
});
export const outlineOfProject = (p: Project): Outline => ({
  title: p.scope?.title ?? "",
  summary: p.scope?.summary ?? "",
  outcomes: p.scope?.outcomes ?? [],
  stages: p.stages ?? [],
  steps: (p.stages ?? []).flatMap((s) => s.steps ?? []),
});
/** Details of topics come with their step, so that the map is there soon. */
export const textsOfOutline = (o: Outline): Wanted =>
  collect((say) => {
    say(o.title, TITLE);
    say(o.summary, 300);
    for (const x of o.outcomes) say(x, 300);
    for (const { title } of o.stages) say(title, TITLE);
    for (const s of o.steps)
      namedIn({ ...s, topics: s.topics?.map((x) => ({ ...x, detail: "" })) }, say);
  });

const has = (t: Translation, text: string) => Object.hasOwn(t.texts, text) || t.kept.includes(text);
export const missingIn = (t: Translation, wanted: Wanted): Wanted =>
  new Map([...wanted].filter(([text]) => !has(t, text)));
const sayIn =
  (t: Translation): Change =>
  (text) =>
    Object.hasOwn(t.texts, text) ? t.texts[text]! : text;

/** The lesson in the other language, or null while a part of it is missing. */
export const stepInto = (step: Step, t: Translation): Step | null =>
  missingIn(t, textsOfStep(step)).size === 0 ? stepIn(step, sayIn(t)) : null;
/**
 * To look at, never to save: the hashes are those of the original. A lesson that is not
 * translated whole has only its names in the other language.
 */
export const contentInto = ({ roadmap, steps, sources }: Content, t: Translation): Content => {
  const say = sayIn(t);
  return {
    roadmap: {
      ...roadmap,
      title: say(roadmap.title),
      summary: say(roadmap.summary),
      outcomes: roadmap.outcomes.map((x) => say(x)),
      assumedKnowledge: roadmap.assumedKnowledge.map((x) => say(x)),
      stages: roadmap.stages.map((s) => ({ ...s, title: say(s.title) })),
    },
    steps: Object.fromEntries(
      Object.entries(steps).map(([id, s]) => [id, stepInto(s, t) ?? namedIn(s, say)]),
    ),
    sources,
  };
};
/** The plan, to look at. */
export const projectInto = (p: Project, t: Translation): Project => {
  const say = sayIn(t);
  return {
    ...p,
    scope: p.scope && {
      ...p.scope,
      title: say(p.scope.title),
      summary: say(p.scope.summary),
      outcomes: p.scope.outcomes.map((x) => say(x)),
    },
    stages:
      p.stages?.map((s) => ({
        ...s,
        title: say(s.title),
        steps: s.steps?.map((x) => namedIn(x, say)) ?? null,
      })) ?? null,
  };
};

const BATCH = { letters: 1800, texts: 14 };
/** As much as a small model can hold together. Whoever closes the app loses one of these at most. */
export const nextBatch = (missing: Wanted): Wanted => {
  const batch: Wanted = new Map();
  let letters = 0;
  for (const [text, max] of missing) {
    if (batch.size === BATCH.texts || (batch.size && letters + text.length > BATCH.letters)) break;
    batch.set(text, max);
    letters += text.length;
  }
  return batch;
};

const count = (text: string, part: RegExp) => text.match(part)?.length ?? 0;
const digits = (text: string) =>
  (text.replace(/\{\{\d+\}\}/g, "").match(/\p{Nd}+/gu) ?? [])
    // Arabic and Hindi have digits of their own, and languages group thousands differently.
    .map((x) => [...x].map((d) => digitOf(d)).join(""))
    .join("");
const digitOf = (d: string) => {
  let zero = d.codePointAt(0)!;
  while (/\p{Nd}/u.test(String.fromCodePoint(zero - 1)) && d.codePointAt(0)! - zero < 9) zero -= 1;
  return d.codePointAt(0)! - zero;
};
const sorted = (text: string) => [...text].sort().join("");

/** What code can see without knowing the language. Null when nothing is wrong. */
export const translationProblem = (
  before: string,
  after: string,
  max: number,
  sameLanguage = false,
): string | null => {
  const { text: masked, parts } = protect(before);
  const marks = [...after.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));
  if ([...marks].sort((a, b) => a - b).join() !== parts.map((_, i) => i + 1).join())
    return parts.length
      ? `it must keep each of ${parts.map((_, i) => `{{${i + 1}}}`).join(" ")} exactly once`
      : "it has a mark such as {{1}} that the original does not have";
  if (sorted(digits(masked)) !== sorted(digits(after))) return "its numbers differ";
  if (count(masked, /_{2,}/g) !== count(after, /_{2,}/g)) return "the gap ___ must stay";
  if (count(masked, /\*\*/g) !== count(after, /\*\*/g)) return "the ** marks must stay";
  if (count(masked, /\n/g) !== count(after, /\n/g)) return "it must keep every line of its own";
  if (count(masked, /^\s*[-*] /gm) !== count(after, /^\s*[-*] /gm))
    return "every line of a list begins with a hyphen";
  if (after.length > max) return `it is too long. Use at most ${max} characters`;
  const words = count(masked, /\p{L}{2,}/gu);
  if (!sameLanguage && words >= 5 && after.trim() === masked.trim()) return "it is not translated";
  if (!Inline.safeParse(restore(after, parts)).success && Inline.safeParse(before).success)
    return "HTML is not allowed";
  return null;
};
const restore = (text: string, parts: string[]) =>
  text.replace(/\{\{(\d+)\}\}/g, (x, n: string) => parts[Number(n) - 1] ?? x);

const TRIES = 3;
/**
 * Translates some texts. Good ones are kept from every answer, and only the others are asked for
 * again. What fails three times stays in the original language.
 */
export const translateTexts = async (
  job: {
    from: string;
    to: string;
    /** The course and the lesson, in words. */
    about: string;
    /** The course teaches a human language, so its examples are not translated. */
    teachesLanguage: boolean;
    texts: Wanted;
    /** Key terms and their translation, so that a word is the same everywhere. */
    terms: Record<string, string>;
  },
  services: Pick<Services, "ask">,
): Promise<{ texts: Record<string, string>; kept: string[] }> => {
  const done: Record<string, string> = {};
  let open = [...job.texts];
  let problems: string[] = [];
  for (let seed = 1; seed <= TRIES && open.length; seed += 1) {
    const all = open
      .map(([text]) => text)
      .join("\n")
      .toLowerCase();
    const terms = Object.entries(job.terms).filter(
      ([term, own]) => term !== own && all.includes(term.toLowerCase()),
    );
    const shape = z.strictObject(
      Object.fromEntries(open.map((_, i) => [`n${i + 1}`, z.string().min(1).max(4000)])),
    );
    let answer: unknown;
    try {
      answer = await services.ask({
        messages: translateMessages({
          ...job,
          from: languageName(job.from),
          to: languageName(job.to),
          texts: open.map(([text]) => protect(text).text),
          terms: terms.slice(0, 30),
          problems,
        }),
        schema: jsonSchemaOf(shape),
        maxTokens: 6000,
        seed,
      });
    } catch (error) {
      if (!(error instanceof UnusableAnswerError)) throw error;
      continue;
    }
    const parsed = shape.safeParse(withoutLongDashes(answer));
    if (!parsed.success) {
      problems = describeIssues(parsed.error).slice(0, 4);
      continue;
    }
    const given = open.map((_, i) => parsed.data[`n${i + 1}`]!);
    const english = slidIntoEnglish(job.to, given);
    if (english.length) {
      problems = english;
      continue;
    }
    problems = [];
    open = open.filter(([text, max], i) => {
      const after = given[i]!.trim();
      const { parts } = protect(text);
      const problem = stuckText(after) ? "it repeats itself" : translationProblem(text, after, max);
      // A title such as "Structure R-Tree" may be the same in both, but not without a second look.
      const same =
        seed === 1 && after === protect(text).text.trim() && count(after, /\p{L}{2,}/gu) >= 2
          ? "it is the same as the original. Translate it, unless the field really says it so"
          : null;
      if (problem ?? same) {
        problems.push(`${JSON.stringify(protect(text).text.slice(0, 60))}: ${problem ?? same}`);
        return true;
      }
      done[text] = restore(after, parts);
      return false;
    });
  }
  return { texts: done, kept: open.map(([text]) => text) };
};

/** Names of topics that a text can use, as they were translated for the map. */
export const termsOf = (o: Outline, t: Translation): Record<string, string> =>
  Object.fromEntries(
    o.steps
      .flatMap((s) => s.topics ?? [])
      .flatMap(({ label }) => (Object.hasOwn(t.texts, label) ? [[label, t.texts[label]!]] : [])),
  );
