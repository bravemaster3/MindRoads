import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { compare, compareWords } from "./index.ts";
import { movedIds } from "./list.ts";
import { edit, makeContent, makeStep, textBlock } from "./testing.ts";

const blocks = ["one", "two", "three"].map((t) => textBlock(t));
const [a, b, c] = [makeStep("a", blocks), makeStep("b"), makeStep("c")];

describe("compare", () => {
  it("finds nothing between equal versions", async () => {
    const content = await makeContent([[a, b], [c]]);
    expect(compare(content, content)).toEqual({ fields: [], steps: [], sources: [] });
  });
  it("names what was added, removed, moved and edited", async () => {
    const before = await makeContent([[a, b], [c]]);
    const extra = makeStep("d");
    const after = await edit(before, ({ roadmap, steps }) => {
      roadmap.title = "Another title";
      const [first, second] = roadmap.stages;
      first!.stepIds = [a.id];
      second!.stepIds = [extra.id, c.id];
      delete steps[b.id];
      steps[extra.id] = extra;
      const step = steps[a.id]!;
      step.blocks = [step.blocks[2]!, step.blocks[0]!, textBlock("two!", step.blocks[1]!.id)];
    });
    const result = compare(before, after);
    expect(result.fields.map((f) => f.field)).toEqual(["title", "stages"]);
    expect(result.steps.map((s) => [s.kind, s.id])).toEqual([
      ["changed", a.id],
      ["added", extra.id],
      ["removed", b.id],
    ]);
    expect(result.steps[0]!.blocks).toMatchObject([
      { id: blocks[2]!.id, edited: false, moved: true },
      { id: blocks[1]!.id, edited: true, moved: false },
    ]);
  });
  it("sees a step that only went to another stage", async () => {
    const before = await makeContent([[a, b], [c]]);
    const after = await edit(before, ({ roadmap }) => {
      roadmap.stages[0]!.stepIds = [a.id];
      roadmap.stages[1]!.stepIds = [b.id, c.id];
    });
    expect(compare(before, after).steps).toMatchObject([{ id: b.id, edited: false, moved: true }]);
  });
});

it("one moved item does not mark its neighbours", () => {
  expect([...movedIds(["a", "b", "c", "d"], ["d", "a", "x", "b", "c"])]).toEqual(["d"]);
  expect(movedIds(["a", "b", "c"], ["a", "c"]).size).toBe(0);
});

describe("compareWords", () => {
  it("marks single words", () =>
    expect(compareWords("Bake it for 30 minutes.", "Bake it for 45 long minutes.")).toEqual([
      { kind: "same", text: "Bake it for " },
      { kind: "removed", text: "30" },
      { kind: "added", text: "45 long" },
      { kind: "same", text: " minutes." },
    ]));
  it("always gives back both texts", async () => {
    const text = fc
      .array(fc.constantFrom("a", "b", "c", " ", ".", "é", "日本"))
      .map((x) => x.join(""));
    await fc.assert(
      fc.property(text, text, (before, after) => {
        const runs = compareWords(before, after);
        const join = (skip: string) =>
          runs
            .filter((r) => r.kind !== skip)
            .map((r) => r.text)
            .join("");
        expect([join("added"), join("removed")]).toEqual([before, after]);
      }),
    );
  });
  it("stays fast on long texts", () => {
    const long = (word: string) => Array.from({ length: 9000 }, (_, i) => `${word}${i}`).join(" ");
    expect(compareWords(long("a"), long("b"))).toHaveLength(2);
  });
});
