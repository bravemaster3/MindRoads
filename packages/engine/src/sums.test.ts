import { describe, expect, it } from "vitest";
import { isSaid, wrongSums } from "./sums.ts";

describe("sums in a text", () => {
  it.each([
    String.raw`$15V \times (2kΩ / (6kΩ + 2kΩ)) = 10V$`,
    "The sum is 3 + 4 = 8.",
    String.raw`$\frac{10}{4} \approx 2.9$`,
    "10000 * exp(3950 * (1/293.15 - 1/298.15)) = 13,435",
  ])("finds what is wrong in %s", (text) => {
    expect(wrongSums(text)).toHaveLength(1);
  });
  it.each([
    String.raw`$R_1 + R_2 = 2k\text{Ω} + 3k\text{Ω} = 5k\text{Ω}$`,
    String.raw`$10\text{V} / 5k\text{Ω} = 2\text{mA}$`,
    String.raw`$3.3V \times (10 / (30 + 10)) = 0.825V$`,
    "(10.2+9.8+10.1+10.5+9.9+10.0+10.3+9.7) / 8 = 10.06",
    "R = V / I = 3.0 / 0.010 = 300 ohms",
    "5 / 220 = 22.7 mA",
    "1 / 3 = 0.33",
    "10 V * 40% = 4 V",
    "2 * 0,5 = 1",
    "12 * 100 = 1,200",
    // Not everything with an equals sign is a sum that code can judge.
    "x = 3, y = 4 and x + y = 7",
    "2x + 3 = 11",
    "f(2) = 5 and a[1] = 7",
    "if n == 3: total = n + 1",
    "On 2026-01-05 = Monday",
    "C4 = 261.6 Hz",
    "1 + 1 = 2 * 1",
    "80 / 2 = 40 - 0",
  ])("leaves %s alone", (text) => {
    expect(wrongSums(text)).toEqual([]);
  });
  it("finds a result in any prefix", () => {
    expect(isSaid(12534.9, "The resistance is 12.5 kΩ.")).toBe(true);
    expect(isSaid(12534.9, "The resistance is 12,535 ohms.")).toBe(true);
    expect(isSaid(12534.9, "The resistance is 13,435 ohms.")).toBe(false);
    expect(isSaid(0.9998, "The result is 0.99 V.")).toBe(false);
    expect(isSaid(0.9998, "The result is 1.00 V.")).toBe(true);
    expect(isSaid(-3, "It falls by 3 V")).toBe(true);
  });
});
