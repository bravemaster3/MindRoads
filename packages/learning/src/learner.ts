import { Id } from "@mindroads/format";
import { z } from "zod";
import { gradeOf, Memory, type Schedule } from "./review.ts";

/**
 * What one person did with one roadmap. It never goes into a roadmap or a file (hard rule 5):
 * only the app imports this package, and the import rules keep it so.
 */
export const SURE = ["guess", "think", "sure"] as const;
export type Sure = (typeof SURE)[number];

export const Answer = z.object({
  step: Id,
  block: Id,
  at: z.iso.datetime(),
  /** The first try of that time. */
  right: z.boolean(),
  hints: z.number(),
  /** The answer was open before the first try. */
  shown: z.boolean(),
  sure: z.enum(SURE).optional(),
  during: z.enum(["test", "review", "alone"]),
});
export type Answer = z.infer<typeof Answer>;

export const Learner = z.object({
  version: z.literal(1),
  roadmap: Id,
  /** Finished steps, the latest one last. "known": the learner said so without the lesson. */
  done: z.array(z.object({ step: Id, at: z.iso.datetime(), known: z.boolean() })),
  opened: z.array(Id),
  answers: z.array(Answer),
  /** What FSRS remembers about each question. */
  memory: z.record(Id, Memory),
  /** Results without any help, by stage, the latest one last. */
  alone: z.array(
    z.object({ stage: Id, at: z.iso.datetime(), right: z.number(), total: z.number() }),
  ),
});
export type Learner = z.infer<typeof Learner>;

export const newLearner = (roadmap: Id): Learner => ({
  version: 1,
  roadmap,
  done: [],
  opened: [],
  answers: [],
  memory: {},
  alone: [],
});
export const readLearner = (text: string): Learner | null => {
  try {
    return Learner.safeParse(JSON.parse(text)).data ?? null;
  } catch {
    return null;
  }
};

export const opening = (l: Learner, step: Id): Learner =>
  l.opened.includes(step) ? l : { ...l, opened: [...l.opened, step] };
export const finishing = (l: Learner, step: Id, now: Date, known = false): Learner => ({
  ...l,
  done: [...l.done.filter((d) => d.step !== step), { step, at: now.toISOString(), known }],
});
export const doingAgain = (l: Learner, step: Id): Learner => ({
  ...l,
  done: l.done.filter((d) => d.step !== step),
});

const MOST_ANSWERS = 5000;
export const answering = (l: Learner, answer: Answer, schedule: Schedule): Learner => ({
  ...l,
  answers: [...l.answers, answer].slice(-MOST_ANSWERS),
  memory: {
    ...l.memory,
    [answer.block]: schedule(l.memory[answer.block], gradeOf(answer), new Date(answer.at)),
  },
});

/** How often the learner was right, for each degree of being sure. */
export const confidenceOf = (learners: readonly Learner[]) => {
  const all = learners.flatMap((l) => l.answers);
  return SURE.map((sure) => {
    const some = all.filter((a) => a.sure === sure);
    return { sure, right: some.filter((a) => a.right).length, total: some.length };
  });
};
