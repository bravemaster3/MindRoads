import { describe, expect, it } from "vitest";
import { sizeOf } from "./concept-map.tsx";

/** Every letter as wide as the next one. */
const measure = (text: string) => text.length * 9;

describe("the size of a box in a drawing", () => {
  it("stays the usual width for short words", () => {
    expect(sizeOf("Skiktröntgen", measure).width).toBe(144);
    expect(sizeOf("Skiktröntgen", measure).height).toBe(43);
  });
  it("grows until a long word fits", () => {
    const word = "Arbetsterapeutbedömning";
    const { width, height } = sizeOf(word, measure);
    expect(width - 24).toBeGreaterThanOrEqual(measure(word));
    expect(height).toBe(43);
  });
  it("puts several words on several lines", () => {
    expect(sizeOf("ett två tre fyra fem sex sju", measure).height).toBe(3 * 19 + 24);
  });
  it("breaks a word that is wider than the widest box, and leaves room for its lines", () => {
    const { width, height } = sizeOf("a".repeat(60), measure);
    expect(width).toBe(260);
    expect(height).toBe(3 * 19 + 24);
    expect(sizeOf(`kort ${"a".repeat(60)}`, measure).height).toBe(4 * 19 + 24);
  });
});
