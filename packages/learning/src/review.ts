import type { Block, Id } from "@mindroads/format";
import { DefaultScheduler, Rating, type Grade } from "ts-fsrs";
import { z } from "zod";
import type { Answer, Learner } from "./learner.ts";

/** The state of one question in FSRS, with dates as text. */
export const Memory = z.object({
  cardId: z.string(),
  stability: z.number(),
  stabilityFast: z.number(),
  difficulty: z.number(),
  state: z.number(),
  scheduleStatus: z.string(),
  dueAt: z.iso.datetime(),
  lastReviewAt: z.iso.datetime().nullable(),
  reps: z.number(),
  lapses: z.number(),
  scheduledDays: z.number(),
  learningStep: z.number(),
});
export type Memory = z.infer<typeof Memory>;
export type Schedule = (memory: Memory | undefined, grade: Grade, now: Date) => Memory;

/** Midnight at the start of the day that is this many days away, where the learner is. */
const dayFrom = (now: Date, days: number) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);

/** Nothing comes back on the same day, and nothing stays away for more than a year. */
export const openSchedule = async (): Promise<Schedule> => {
  const fsrs = await DefaultScheduler({
    version: "FSRS-7",
    enableShortTerm: false,
    enableFuzz: false,
    maximumInterval: 365,
  });
  type Card = ReturnType<typeof fsrs.newCard>;
  return (memory, grade, now) => {
    const card = memory
      ? ({
          ...memory,
          dueAt: new Date(memory.dueAt),
          lastReviewAt: memory.lastReviewAt && new Date(memory.lastReviewAt),
        } as Card)
      : fsrs.newCard({ now });
    // A clock that was set back must not break the review.
    const at = card.lastReviewAt && card.lastReviewAt > now ? card.lastReviewAt : now;
    const next = fsrs.review({ card, grade, now: at }).card;
    const tomorrow = dayFrom(now, 1);
    return Memory.parse({
      ...next,
      // A missed question always comes tomorrow, also when it was known well before.
      dueAt: (grade !== Rating.Again && next.dueAt > tomorrow
        ? next.dueAt
        : tomorrow
      ).toISOString(),
      lastReviewAt: next.lastReviewAt?.toISOString() ?? null,
    });
  };
};

/** Seen before answering is not remembered. With hints it was hard. */
export const gradeOf = ({ right, hints, shown }: Pick<Answer, "right" | "hints" | "shown">) =>
  !right || shown ? Rating.Again : hints > 0 ? Rating.Hard : Rating.Good;

/** Only what the app can mark comes back, because nobody wants to mark themselves every day. */
export const canReview = (b: Block): boolean =>
  b.type === "practice" && b.exercise.kind !== "do_it_offline";

export interface DueQuestion {
  roadmap: Id;
  step: Id;
  block: Id;
  /** When it came up for review. */
  due: Date;
}
export interface Course {
  learner: Learner;
  steps: Readonly<Record<Id, { blocks: readonly Block[] }>>;
}

/** Everything from finished steps, with the day it should come back. */
const waitingIn = ({ learner, steps }: Course): DueQuestion[] =>
  learner.done.flatMap(({ step, at, known }) =>
    (steps[step]?.blocks ?? []).filter(canReview).flatMap(({ id: block }) => {
      const memory = learner.memory[block];
      // What somebody knew already is not asked, unless it was answered here once.
      if (!memory && known) return [];
      const due = memory ? new Date(memory.dueAt) : dayFrom(new Date(at), 1);
      return [{ roadmap: learner.roadmap, step, block, due }];
    }),
  );

const SECONDS_EACH = 40;
export const minutesOf = (questions: number) =>
  Math.max(1, Math.round((questions * SECONDS_EACH) / 60));

export interface Today {
  now: DueQuestion[];
  /** Due as well, but more than fits into the time that the learner chose. */
  later: number;
  /** When the next one comes, if nothing is due. */
  next: Date | null;
}
/**
 * The review of today. Days that were missed never pile up: the time stays the same, the oldest
 * questions come first, and the rest waits.
 */
export const todayOf = (courses: readonly Course[], minutes: number, now: Date): Today => {
  const all = courses.flatMap(waitingIn).sort((a, b) => +a.due - +b.due);
  const due = all.filter((x) => x.due < dayFrom(now, 1));
  const today = dayFrom(now, 0);
  const did = courses
    .flatMap((c) => c.learner.answers)
    .filter((a) => a.during === "review" && new Date(a.at) >= today).length;
  const room = Math.max(0, Math.round((minutes * 60) / SECONDS_EACH) - did);
  return {
    now: due.slice(0, room),
    later: Math.max(0, due.length - room),
    next: due.length === 0 ? (all[0]?.due ?? null) : null,
  };
};
