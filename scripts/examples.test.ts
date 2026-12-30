import { contentProblems, readRoadmapFile, writeRoadmapFile } from "@mindroads/format";
import { describe, expect, it } from "vitest";
import { examples } from "../apps/desktop/src/examples/index.ts";

describe.each(Object.entries(examples))("example %s", (_, make) => {
  it("is valid, comes back from a file, and stays under 150 KB", async () => {
    const content = await make();
    expect(await contentProblems(content)).toEqual([]);
    const file = await writeRoadmapFile(content);
    expect(file.length).toBeLessThan(150_000);
    expect((await readRoadmapFile(file)).content).toEqual(content);
  });
  it("opens every step with a question, and gives each one practice", async () => {
    for (const step of Object.values((await make()).steps)) {
      const types = step.blocks.map((b) => b.type).filter((t) => t !== "warning");
      expect(types[0], step.title).toBe("predict");
      expect(
        types.some((t) => t === "practice" || t === "project"),
        step.title,
      ).toBe(true);
    }
  });
  it("uses every source and shows every fact in the text", async () => {
    const { steps, sources } = await make();
    const all = JSON.stringify(Object.values(steps).map((s) => [s.blocks, s.claims]));
    for (const id of Object.keys(sources)) expect(all, sources[id]!.title).toContain(id);
    for (const step of Object.values(steps))
      for (const claim of step.claims)
        expect(JSON.stringify(step.blocks), claim.text).toContain(`[[claim:${claim.id}]]`);
  });
});
