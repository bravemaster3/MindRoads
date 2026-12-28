import { newId, type Block, type Exercise } from "@mindroads/format";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  HELP_STYLES,
  aloneQuestions,
  answering,
  changed,
  confidenceOf,
  finishing,
  helpFor,
  newLearner,
  openSchedule,
  readLearner,
  todayOf,
  type Answer,
  type Learner,
} from "./index.ts";

const schedule = await openSchedule();
const day = (n: number, hour = 10) => new Date(2026, 0, 1 + n, hour);
const question = (id = newId()): Block => ({
  id,
  type: "practice",
  exercise: {
    kind: "numeric",
    prompt: "2 + 2?",
    hints: ["Count", "On your hand"],
    explanation: "It is 4.",
    data: { unit: "" },
    answer: { value: 4, tolerance: 0 },
  },
});
const course = (count: number, finished = day(0)) => {
  const step = newId();
  const blocks = Array.from({ length: count }, () => question());
  return {
    step,
    steps: { [step]: { blocks } },
    learner: finishing(newLearner(newId()), step, finished),
  };
};
const answer = (step: string, block: string, at: Date, more: Partial<Answer> = {}): Answer => ({
  step,
  block,
  at: at.toISOString(),
  right: true,
  hints: 0,
  shown: false,
  during: "review",
  ...more,
});

describe("help", () => {
  const steps = fc.array(fc.constantFrom("hint", "wrong", "right"), { maxLength: 20 });
  it("never opens the answer early in Coach, whatever the learner presses", () =>
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 4 }), steps, (hints, presses) => {
        const now = { hints, opened: 0, tries: 0, right: false };
        for (const press of presses) {
          const help = helpFor("coach", now);
          // One more hint at a time, and never one that is not there.
          expect(help.hints).toBeLessThanOrEqual(Math.min(hints, now.opened + 1));
          if (help.answer) expect(now.right || (now.tries > 0 && now.opened === hints)).toBe(true);
          if (press === "hint") now.opened = Math.min(help.hints, now.opened + 1);
          else now.tries += 1;
          if (press === "right") now.right = true;
        }
      }),
    ));
  it("gives one hint in Balanced, everything in Show, and nothing alone", () => {
    const start = { hints: 3, opened: 0, tries: 0, right: false };
    expect(HELP_STYLES.map((s) => helpFor(s, start))).toEqual([
      { hints: 1, answer: false },
      { hints: 1, answer: false },
      { hints: 3, answer: true },
    ]);
    expect(helpFor("balanced", { ...start, opened: 1 })).toEqual({ hints: 1, answer: true });
    expect(helpFor("alone", start)).toEqual({ hints: 0, answer: false });
    expect(helpFor("alone", { ...start, tries: 1 })).toEqual({ hints: 0, answer: true });
  });
});

describe("review", () => {
  it("brings questions back from the next day on, and not on the same one", () => {
    const c = course(3);
    expect(todayOf([c], 10, day(0, 23)).now).toEqual([]);
    expect(todayOf([c], 10, day(0, 23)).next).toEqual(day(1, 0));
    expect(todayOf([c], 10, day(1, 0)).now).toHaveLength(3);
  });
  it("comes later and later when it goes well, and tomorrow when it does not", () => {
    const [step, block] = [newId(), newId()];
    let learner = newLearner(newId());
    const gaps: number[] = [];
    let now = day(0);
    for (let i = 0; i < 4; i += 1) {
      learner = answering(learner, answer(step, block, now), schedule);
      const due = new Date(learner.memory[block]!.dueAt);
      gaps.push((+due - +now) / 86_400_000);
      now = due;
    }
    expect(gaps).toEqual(gaps.toSorted((a, b) => a - b));
    expect(gaps[0]).toBeGreaterThan(1);
    expect(gaps[3]).toBeLessThanOrEqual(366);
    const late = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23);
    for (const bad of [{ right: false }, { shown: true }]) {
      const missed = answering(learner, answer(step, block, late, bad), schedule);
      const due = new Date(missed.memory[block]!.dueAt);
      expect(+due).toBeGreaterThan(+late);
      expect(+due - +late).toBeLessThan(2 * 86_400_000);
    }
  });
  it("never asks for more than the time of the day, however long somebody was away", () => {
    const c = course(200);
    const today = todayOf([c], 10, day(90));
    expect(today.now).toHaveLength(15);
    expect(today.later).toBe(185);
    const [first] = today.now;
    const after = answering(c.learner, answer(c.step, first!.block, day(90)), schedule);
    const rest = todayOf([{ ...c, learner: after }], 10, day(90, 12));
    expect(rest.now).toHaveLength(14);
    expect(rest.now).not.toContainEqual(first);
  });
  it("does not ask what somebody knew already, or what is gone from the lesson", () => {
    const c = course(2);
    const known = { ...c, learner: finishing(c.learner, c.step, day(0), true) };
    expect(todayOf([known], 10, day(5))).toEqual({ now: [], later: 0, next: null });
    expect(todayOf([{ ...c, steps: {} }], 10, day(5)).now).toEqual([]);
  });
  it("survives a clock that was set back", () => {
    const c = course(1);
    const block = c.steps[c.step]!.blocks[0]!.id;
    const later = answering(c.learner, answer(c.step, block, day(9)), schedule);
    expect(() => answering(later, answer(c.step, block, day(2)), schedule)).not.toThrow();
  });
});

describe("the learner", () => {
  it("is the same after saving", () => {
    const c = course(1);
    const block = c.steps[c.step]!.blocks[0]!.id;
    const learner = answering(c.learner, answer(c.step, block, day(1), { sure: "sure" }), schedule);
    expect(readLearner(JSON.stringify(learner))).toEqual(learner);
    expect(readLearner("{}")).toBeNull();
    expect(readLearner("no")).toBeNull();
  });
  it("counts how often being sure was right", () => {
    const answers = [true, true, false].map((right) =>
      answer(newId(), newId(), day(0), { right, sure: "sure" }),
    );
    const learner: Learner = { ...newLearner(newId()), answers };
    expect(confidenceOf([learner]).at(-1)).toEqual({ sure: "sure", right: 2, total: 3 });
  });
  it("is asked something from every step of a stage, first what went wrong", () => {
    const steps = [0, 1].map(() => ({
      id: newId(),
      blocks: Array.from({ length: 5 }, () => question()),
    }));
    const wrong = steps[0]!.blocks[4]!.id;
    const learner = {
      ...newLearner(newId()),
      answers: [answer(steps[0]!.id, wrong, day(0), { right: false })],
    };
    const picked = aloneQuestions(steps, learner);
    expect(picked).toHaveLength(6);
    expect(new Set(picked.map((p) => p.step)).size).toBe(2);
    expect(picked.map((p) => p.block)).toContain(wrong);
  });
});

describe("a question in a changed form", () => {
  const common = { prompt: "?", hints: ["a", "b"], explanation: "" };
  const words = fc.uniqueArray(fc.stringMatching(/^[a-z]{3,8}$/), { minLength: 3, maxLength: 6 });
  it("has the same right answer", () =>
    fc.assert(
      fc.property(words, fc.string(), (items, seed) => {
        const correct = [0, 2];
        const choice = changed(
          { ...common, kind: "choice", data: { options: items }, answer: { correct } },
          seed,
        ) as Extract<Exercise, { kind: "choice" }>;
        expect(new Set(choice.answer.correct.map((i) => choice.data.options[i]))).toEqual(
          new Set(correct.map((i) => items[i])),
        );
        const order = items.map((_, i) => items.length - 1 - i);
        const row = changed(
          { ...common, kind: "order", data: { items }, answer: { order } },
          seed,
        ) as Extract<Exercise, { kind: "order" }>;
        expect(row.answer.order.map((i) => row.data.items[i])).toEqual(order.map((i) => items[i]));
        const right = items.map((x) => x.toUpperCase());
        const pairs = items.map((_, i): [number, number] => [i, i]);
        const match = changed(
          { ...common, kind: "match", data: { left: items, right }, answer: { pairs } },
          seed,
        ) as Extract<Exercise, { kind: "match" }>;
        for (const [l, r] of match.answer.pairs)
          expect(match.data.right[r]).toBe(match.data.left[l]!.toUpperCase());
      }),
    ));
  it("leaves true and false, and options that point at others, in their places", () => {
    for (const options of [
      ["True", "False"],
      ["One", "Two", "All of the above"],
    ]) {
      const e: Exercise = {
        ...common,
        kind: "choice",
        data: { options },
        answer: { correct: [0] },
      };
      expect(changed(e, "x")).toBe(e);
    }
  });
});
