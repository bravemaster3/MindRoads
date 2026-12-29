import { expect, it } from "vitest";
import { following, nextAfter, numbersOf, type Stop } from "./next.ts";

const stop = (id: string, ...needs: string[]): Stop => ({ id, title: id, needs });
/** Two ways from "a", which meet in "e". */
const road = [stop("a"), stop("b", "a"), stop("c", "a"), stop("d", "b"), stop("e", "c", "d")];
const after = (from: string | undefined, ...done: string[]) =>
  nextAfter(road, new Set(done), from)?.id;

it("begins at the beginning", () => {
  expect(after(undefined)).toBe("a");
});
it("goes on in the order of the numbers, also when a later step builds on this one", () => {
  expect(after("a", "a")).toBe("b");
  expect(after("b", "a", "b")).toBe("c");
});
it("follows the numbers and never jumps", () => {
  expect(road.map((s) => following(road, s.id)?.id)).toEqual(["b", "c", "d", "e", undefined]);
  expect(following(road, "gone")).toBeUndefined();
});
it("goes on from where the learner is, and not back to the start", () => {
  expect(after("c", "c")).toBe("a");
  expect(after("b", "b")).toBe("d");
});
it("comes back for what was left out, before a step that needs it", () => {
  expect(after("d", "a", "b", "d")).toBe("c");
});
it("counts a step that is left without the test as enough to go on, but never repeats it", () => {
  expect(after("a")).toBe("b");
  expect(after("e", "a", "b", "c", "d")).toBeUndefined();
  expect(after("e", "a", "b", "c", "d", "e")).toBeUndefined();
});
it("does not wait for a step that is not there", () => {
  expect(nextAfter([stop("x", "gone")], new Set())?.id).toBe("x");
});
it("numbers the steps after the plan, also while some are not written", () => {
  const content = { roadmap: { stages: [{ stepIds: ["b"] }, { stepIds: ["d"] }] } } as never;
  expect([...numbersOf(content, road)].slice(0, 2)).toEqual([
    ["a", 1],
    ["b", 2],
  ]);
  expect(numbersOf(content, undefined).get("d")).toBe(2);
});
