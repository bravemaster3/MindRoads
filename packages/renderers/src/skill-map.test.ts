import { expect, it } from "vitest";
import { roundedPath } from "./concept-map.tsx";
import { connect, rowsOf } from "./skill-map.tsx";

const link = (from: string, to: string) => ({ from, to });

it("puts steps side by side when neither needs the other", () => {
  const links = [link("a", "b"), link("a", "c"), link("b", "d"), link("c", "d"), link("x", "a")];
  expect(rowsOf(["a", "b", "c", "d"], links)).toEqual([["a"], ["b", "c"], ["d"]]);
  expect(rowsOf(["a", "b", "c", "d"], [])).toEqual([["a", "b", "c"], ["d"]]);
});
it("survives a circle, which the format refuses", () => {
  expect(
    rowsOf(["a", "b"], [link("a", "b"), link("b", "a")])
      .flat()
      .sort(),
  ).toEqual(["a", "b"]);
});
it("leaves no step hanging loose", () => {
  expect(connect(["a", "b"], ["c"], [link("a", "c")])).toEqual([
    ["a", "c"],
    ["b", "c"],
  ]);
  expect(connect(["a"], ["b", "c", "d"], []).map(([, to]) => to)).toEqual(["b", "c", "d"]);
});
it("rounds the corners of a line and keeps its ends", () => {
  const path = roundedPath([
    { x: 0, y: 0 },
    { x: 50, y: 0 },
    { x: 50, y: 50 },
  ]);
  expect(path).toBe("M0 0L40 0Q50 0 50 10L50 50");
});
