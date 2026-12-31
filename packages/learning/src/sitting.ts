import { Id, newId } from "@mindroads/format";
import { z } from "zod";

/**
 * One time that somebody sits an old exam, or a mix of several. It names the questions and holds
 * the answers, never the words of the paper.
 */
export const Sitting = z.object({
  id: Id,
  name: z.string(),
  at: z.iso.datetime(),
  /** In seconds. Without it nobody counts. */
  limit: z.number().nullable(),
  /** Seconds with the exam open. Closing the app stops the clock. */
  spent: z.number(),
  questions: z.array(z.object({ paper: Id, at: z.number() })).min(1),
  /** By place in this sitting: the chosen options. */
  answers: z.record(z.string(), z.array(z.number())),
  /** To look at again. */
  marked: z.array(z.number()),
  /** The last question that was opened. */
  reached: z.number(),
  ended: z.iso.datetime().nullable(),
  /** Questions at the end of a lesson, answered one by one. The list of exams leaves them out. */
  lesson: Id.optional(),
});
export type Sitting = z.infer<typeof Sitting>;
export const Sittings = z.object({ version: z.literal(1), roadmap: Id, list: z.array(Sitting) });
export type Sittings = z.infer<typeof Sittings>;

/** What a question has to say about itself here. */
export interface Asked {
  paper: Id;
  at: number;
  right: readonly number[];
  /** The first question of the same case. */
  opens: number;
}
export const nameOfQuestion = (x: { paper: Id; at: number }) => `${x.paper} ${x.at}`;

export const newSitting = (
  name: string,
  questions: readonly { paper: Id; at: number }[],
  minutes: number | null,
  now: Date,
): Sitting => ({
  id: newId(),
  name,
  at: now.toISOString(),
  limit: minutes === null ? null : Math.round(minutes * 60),
  spent: 0,
  questions: questions.map(({ paper, at }) => ({ paper, at })),
  answers: {},
  marked: [],
  reached: 0,
  ended: null,
});

const sameChoice = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

export const isRight = (s: Sitting, i: number, asked: Asked | undefined) =>
  asked !== undefined && sameChoice(s.answers[i] ?? [], asked.right);

/** How each question went the last time: right, or missed. A question without an answer is missed. */
export const historyOf = (
  sittings: readonly Sitting[],
  find: (name: string) => Asked | undefined,
): Map<string, boolean> => {
  const last = new Map<string, boolean>();
  for (const s of sittings.filter((x) => x.ended).sort((a, b) => a.at.localeCompare(b.at)))
    s.questions.forEach((q, i) => {
      const asked = find(nameOfQuestion(q));
      if (asked) last.set(nameOfQuestion(q), isRight(s, i, asked));
    });
  return last;
};

/**
 * Questions from several papers: first those that were missed or never seen, then the others. One
 * for each case, because a later question of a case tells the answer of an earlier one.
 */
export const mixOf = <T extends Asked>(
  pool: readonly T[],
  count: number,
  history: ReadonlyMap<string, boolean>,
  random: () => number = Math.random,
): T[] => {
  const shuffled = pool.map((q) => ({ q, by: random() })).sort((a, b) => a.by - b.by);
  const late = (q: T) => (history.get(nameOfQuestion(q)) === true ? 1 : 0);
  const cases = new Set<string>();
  return shuffled
    .map(({ q }) => q)
    .sort((a, b) => late(a) - late(b))
    .filter((q) => {
      const one = `${q.paper} ${q.opens}`;
      return !cases.has(one) && cases.add(one);
    })
    .slice(0, count);
};

/** A later question of the same case was open, and it tells the answer of this one. */
export const isClosed = (s: Sitting, i: number, asked: readonly (Asked | undefined)[]) => {
  const [here, next] = [asked[i], asked[i + 1]];
  return (
    s.reached > i &&
    here !== undefined &&
    next !== undefined &&
    here.paper === next.paper &&
    here.opens === next.opens
  );
};

export const choosing = (s: Sitting, i: number, choice: number[]): Sitting => ({
  ...s,
  answers: { ...s.answers, [i]: choice },
});
export const marking = (s: Sitting, i: number): Sitting => ({
  ...s,
  marked: s.marked.includes(i) ? s.marked.filter((x) => x !== i) : [...s.marked, i],
});

export const resultOf = (
  s: Sitting,
  asked: readonly (Asked | undefined)[],
  areaOf: (i: number) => string | undefined,
) => {
  const known = s.questions.map((_, i) => i).filter((i) => asked[i]);
  const right = known.filter((i) => isRight(s, i, asked[i]));
  const areas = new Map<string, { right: number; total: number }>();
  for (const i of known) {
    const area = areaOf(i);
    if (!area) continue;
    const x = areas.get(area) ?? { right: 0, total: 0 };
    areas.set(area, { right: x.right + (right.includes(i) ? 1 : 0), total: x.total + 1 });
  }
  return {
    right: right.length,
    total: known.length,
    missed: known.filter((i) => !right.includes(i)),
    empty: known.filter((i) => !s.answers[i]?.length).length,
    /** The weakest first. */
    areas: [...areas]
      .map(([area, x]) => ({ area, ...x }))
      .sort((a, b) => a.right / a.total - b.right / b.total || b.total - a.total),
  };
};

/**
 * The question is about an article or a table that stands somewhere else in the exam, so it cannot
 * be answered from its own words. This looks at the words only, and can be wrong.
 */
export const asksAboutText = (text: string): boolean =>
  ABOUT_TEXT.some((words) => words.test(text));
const ABOUT_TEXT = [
  /författar(na|en|nas|ens)\b|\b(artikeln|studiens|(denna|den här|i) (forsknings)?studien?)\b/i,
  /\b(the|this) (article|authors?|stud(y|ies)|trial|paper)\b/i,
  /\b(les auteurs|l['’]article|cette étude|l['’]étude)\b/i,
  /\b(die autor(en|innen)|der artikel|(diese|dieser|der) studie)\b/i,
  /\b(figur|tabell|table|tableau|figure|tabelle|abbildung) ?\d/i,
];
