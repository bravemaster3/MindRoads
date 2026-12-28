import { expect, it } from "vitest";
import { placeOf } from "./words.ts";

it("finds whole words only, in any case and any script", () => {
  expect(placeOf("Vid migrän ges vila", "Migrän")).toBe(4);
  expect(placeOf("Migränanfall", "migrän")).toBe(-1);
  expect(placeOf("en hjärtsvikt.", "hjärtsvikt")).toBe(3);
  expect(placeOf("Use C++ (fast)", "C++")).toBe(4);
  expect(placeOf("这是头痛的原因", "头痛")).toBe(2);
  expect(placeOf("anything", " ")).toBe(-1);
});
