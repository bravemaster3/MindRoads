import { newId } from "@mindroads/format";
import { describe, expect, it } from "vitest";
import {
  choosing,
  historyOf,
  isClosed,
  mixOf,
  nameOfQuestion,
  newSitting,
  resultOf,
  Sitting,
  type Asked,
} from "./sitting.ts";

const paper = newId();
// 0 and 1 tell one story.
const pool: Asked[] = [0, 0, 2, 3, 4, 5].map((opens, at) => ({ paper, at, right: [1], opens }));
const by = new Map(pool.map((q) => [nameOfQuestion(q), q]));
const sat = (answers: Record<string, number[]>, at = "2026-01-01T10:00:00.000Z"): Sitting => ({
  ...newSitting("May", pool, 90, new Date(at)),
  answers,
  ended: at,
});

describe("sitting an old exam", () => {
  it("counts an empty answer as missed, and shows the weakest subject first", () => {
    const s = sat({ 0: [1], 1: [1], 2: [0], 3: [1] });
    expect(Sitting.parse(s)).toEqual(s);
    expect(s.limit).toBe(5400);
    expect(resultOf(s, pool, (i) => (i < 2 ? "Heart" : i < 4 ? "Lungs" : undefined))).toEqual({
      right: 3,
      total: 6,
      missed: [2, 4, 5],
      empty: 2,
      areas: [
        { area: "Lungs", right: 1, total: 2 },
        { area: "Heart", right: 2, total: 2 },
      ],
    });
  });
  it("closes a question when a later one of the same case was open", () => {
    const s = { ...sat({}), reached: 1 };
    expect([0, 1, 2].map((i) => isClosed(s, i, pool))).toEqual([true, false, false]);
    expect(isClosed({ ...s, reached: 0 }, 0, pool)).toBe(false);
  });
  it("remembers only how it went the last time", () => {
    const first = sat({ 2: [0], 3: [1] });
    const second = choosing(sat({}, "2026-02-01T10:00:00.000Z"), 2, [1]);
    const history = historyOf([second, first], (name) => by.get(name));
    expect(history.get(`${paper} 2`)).toBe(true);
    expect(history.get(`${paper} 3`)).toBe(false);
    expect(historyOf([{ ...first, ended: null }], (name) => by.get(name)).size).toBe(0);
  });
  it("mixes new and missed questions first, one of each case", () => {
    const history = new Map([
      [`${paper} 2`, true],
      [`${paper} 3`, false],
    ]);
    let n = 0;
    const mix = mixOf(pool, 4, history, () => (n += 1));
    expect(mix.map((q) => q.at)).toEqual([0, 3, 4, 5]);
    expect(mixOf(pool, 50, history).map((q) => q.at)).toHaveLength(5);
  });
});
