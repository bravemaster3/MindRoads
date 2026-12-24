import type { Computer } from "@mindroads/host";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fitOf, PATIENCE, suggest, type ListedModel } from "./suggest.ts";

const { models } = JSON.parse(
  readFileSync(new URL("../../../apps/desktop/src/models.json", import.meta.url), "utf8"),
) as { models: ListedModel[] };
const GB = 1024 ** 3;
const computer = (memory: number, free: number, more: Partial<Computer> = {}): Computer => ({
  memoryTotal: memory * GB,
  memoryFree: free * GB,
  diskFree: 200e9,
  threads: 8,
  sharedMemory: false,
  graphics: [],
  supported: true,
  ...more,
});
const fits = (c: Computer, installed: string[] = [], speeds = {}) =>
  models.map((m) => fitOf(m, c, installed, speeds));
const card = (total: number, free: number) => ({
  graphics: [{ name: "Card", total: total * GB, free: free * GB }],
});

describe("the suggested model", () => {
  it("exists for an ordinary laptop, and is quick enough there", () => {
    const { now } = suggest(fits(computer(8, 5)));
    expect(now?.place).toBe("processor");
    expect(now!.seconds).toBeLessThanOrEqual(PATIENCE);
    expect(now!.model.processor.gigabytes).toBeLessThan(4.5);
  });
  it("is the best one on a strong card", () => {
    const { now, later } = suggest(fits(computer(32, 20, card(16, 14))));
    expect(now?.model.quality).toBe(Math.max(...models.map((m) => m.quality)));
    expect(now?.place).toBe("graphics");
    expect(later).toBeNull();
  });
  it("looks at what is free now, and says what closing programs would give", () => {
    const { now, later } = suggest(fits(computer(32, 20, card(16, 4.5))));
    expect(now!.model.graphics.gigabytes + 1).toBeLessThanOrEqual(4.5);
    expect(later!.model.quality).toBeGreaterThan(now!.model.quality);
    const full = suggest(fits(computer(8, 0.5)));
    expect(full.now).toBeNull();
    expect(full.later).not.toBeNull();
  });
  it("uses the shared memory of a Mac", () => {
    const mac = fits(computer(16, 10, { sharedMemory: true }));
    expect(suggest(mac).now?.place).toBe("graphics");
    expect(mac.find((f) => f.model.id === "gemma-4-12b")!.place).toBeNull();
  });
  it("is none on a computer that is too small, too full, or has no program", () => {
    expect(suggest(fits(computer(4, 3)))).toEqual({ now: null, later: null });
    expect(suggest(fits(computer(16, 12, { diskFree: 1e9 }))).now).toBeNull();
    expect(suggest(fits(computer(16, 12, { supported: false }))).now).toBeNull();
    const [first] = models;
    const full = fits(computer(16, 12, { diskFree: 1e9 }), [first!.file]);
    expect(suggest(full).now?.model.id).toBe(first!.id);
  });
  it("believes a measured speed more than a guess", () => {
    const c = computer(8, 6);
    const before = suggest(fits(c)).now!;
    const slow = { [before.model.file]: { reads: 10, writes: 1 } };
    const after = fits(c, [], slow).find((f) => f.model.id === before.model.id)!;
    expect(after.measured).toBe(true);
    expect(after.seconds).toBeGreaterThan(PATIENCE);
  });
});
