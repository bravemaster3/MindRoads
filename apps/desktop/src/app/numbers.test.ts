import { expect, it } from "vitest";
import { numbersIn } from "./numbers.ts";

it("reads numbers and ranges of lessons", () => {
  expect(numbersIn(" ", 72)).toBeNull();
  expect(numbersIn("18, 29, 40, 51-53 and 60", 72)).toEqual([18, 29, 40, 51, 52, 53, 60]);
  expect(numbersIn("3 3 1", 72)).toEqual([1, 3]);
  expect(numbersIn("70-999, 0", 72)).toEqual([70, 71, 72]);
  expect(numbersIn("all of them", 72)).toEqual([]);
});
