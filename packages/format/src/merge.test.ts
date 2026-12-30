import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { combine, newId, sameContent, Roadmap, contentProblems, type Content } from "./index.ts";
import { edit, makeContent, makeSource, makeStep, textBlock } from "./testing.ts";

const three = () => ["one", "two", "three"].map((t) => textBlock(t));
const start = async () => {
  const steps = [makeStep("a", three()), makeStep("b", three()), makeStep("c", three())] as const;
  return { steps, base: await makeContent([[steps[0], steps[1]], [steps[2]]]) };
};
const bodies = (c: Content, id: string) =>
  c.steps[id]!.blocks.map((b) => (b.type === "text" ? b.body : b.type));

describe("combine", () => {
  it("joins changes to different blocks of one step", async () => {
    const { base, steps } = await start();
    const id = steps[0].id;
    const ours = await edit(base, (c) => {
      c.steps[id]!.blocks[0] = textBlock("ONE", steps[0].blocks[0]!.id);
    });
    const theirs = await edit(base, (c) => {
      c.steps[id]!.blocks[2] = textBlock("THREE", steps[0].blocks[2]!.id);
      c.steps[id]!.blocks.push(textBlock("four"));
    });
    const { content, open } = await combine(base, ours, theirs);
    expect(open).toEqual([]);
    expect(bodies(content, id)).toEqual(["ONE", "two", "THREE", "four"]);
  });
  it("shows both sides of one changed block, and follows the choice", async () => {
    const { base, steps } = await start();
    const { id, blocks } = steps[0];
    const change = (text: string) =>
      edit(base, (c) => {
        c.steps[id]!.blocks[1] = textBlock(text, blocks[1]!.id);
      });
    const [ours, theirs] = [await change("mine"), await change("yours")];
    const { content, open } = await combine(base, ours, theirs);
    expect(bodies(content, id)[1]).toBe("mine");
    expect(open).toMatchObject([
      {
        path: ["steps", id, "blocks", blocks[1]!.id],
        ours: { body: "mine" },
        theirs: { body: "yours" },
      },
    ]);
    const chosen = await combine(base, ours, theirs, () => "theirs");
    expect(chosen.open).toEqual([]);
    expect(bodies(chosen.content, id)[1]).toBe("yours");
  });
  it("keeps a step that one side removed and the other improved", async () => {
    const { base, steps } = await start();
    const id = steps[2].id;
    const removed = await edit(base, (c) => {
      delete c.steps[id];
      c.roadmap.stages.pop();
    });
    const improved = await edit(base, (c) => {
      c.steps[id]!.title = "Better";
    });
    for (const [ours, theirs] of [
      [removed, improved],
      [improved, removed],
    ] as const) {
      const { content, open } = await combine(base, ours, theirs);
      expect(content.steps[id]?.title).toBe("Better");
      expect(content.roadmap.stages).toHaveLength(2);
      expect(open.map((o) => o.path)).toEqual([["steps", id]]);
    }
    const chosen = await combine(base, removed, improved, () => "ours");
    expect(chosen.content.steps[id]).toBeUndefined();
  });
  it("keeps the claims and sources that a surviving block needs", async () => {
    const [source, claim] = [makeSource(), newId()];
    const step = makeStep("a", three());
    step.claims = [
      {
        id: claim,
        text: "A fact",
        status: "supported",
        evidence: [{ sourceId: source.id, quote: "a fact", matched: "exact" }],
      },
    ];
    const base = await makeContent([[step]], [source]);
    const ours = await edit(base, (c) => {
      c.steps[step.id]!.claims = [];
      c.sources = {};
    });
    const theirs = await edit(base, (c) => {
      c.steps[step.id]!.blocks.push(textBlock(`See [[claim:${claim}]]`));
    });
    const { content } = await combine(base, ours, theirs);
    expect(content.steps[step.id]!.claims).toHaveLength(1);
    expect(Object.keys(content.sources)).toEqual([source.id]);
  });
  it("does not let two links form a circle", async () => {
    const { base, steps } = await start();
    const link = (from: number, to: number) =>
      edit(base, (c) => {
        c.roadmap.links.push({ from: steps[from]!.id, to: steps[to]!.id, kind: "requires" });
      });
    const { content, open } = await combine(base, await link(0, 1), await link(1, 0));
    expect(content.roadmap.links).toEqual([
      { from: steps[0].id, to: steps[1].id, kind: "requires" },
    ]);
    expect(open.map((o) => o.path)).toEqual([["links"]]);
  });
  it("reports a step that both sides moved to different stages", async () => {
    const { base, steps } = await start();
    const id = steps[0].id;
    const extra = await edit(base, (c) => {
      c.roadmap.stages.push({ id: newId(), title: "Third", stepIds: [] });
    });
    const move = (stage: number) =>
      edit(extra, (c) => {
        c.roadmap.stages[0]!.stepIds.shift();
        c.roadmap.stages[stage]!.stepIds.push(id);
      });
    const { open } = await combine(extra, await move(1), await move(2));
    expect(open.map((o) => o.path)).toEqual([["steps", id, "stage"]]);
  });
});

/** Random edits. Numbers pick an item by position, so every sequence of edits is possible. */
const editArbitrary = fc.record({
  kind: fc.constantFrom(
    ...(["editBlock", "addBlock", "removeBlock", "moveBlock", "addStep", "removeStep"] as const),
    ...(["moveStep", "title", "addStage", "removeStage", "link", "outcome"] as const),
  ),
  x: fc.nat(1000),
  y: fc.nat(1000),
});
type Edit = typeof editArbitrary extends fc.Arbitrary<infer T> ? T : never;
let counter = 0;
const apply = (content: Content, edits: readonly Edit[], added: string[] = []) =>
  edit(content, (c) => {
    for (const { kind, x, y } of edits) {
      const { stages, links } = c.roadmap;
      const ids = Object.keys(c.steps);
      const step = c.steps[ids[x % ids.length]!]!;
      const at = y % step.blocks.length;
      const stage = stages[y % stages.length]!;
      const drop = (id: string) => {
        for (const s of stages) s.stepIds = s.stepIds.filter((other) => other !== id);
      };
      const fresh = () => {
        const text = `new ${(counter += 1)}`;
        added.push(text);
        return text;
      };
      if (kind === "editBlock") step.blocks[at] = textBlock(fresh(), step.blocks[at]!.id);
      if (kind === "addBlock") step.blocks.splice(at, 0, textBlock(fresh()));
      if (kind === "removeBlock" && step.blocks.length > 1) step.blocks.splice(at, 1);
      if (kind === "moveBlock") step.blocks.push(...step.blocks.splice(at, 1));
      if (kind === "addStep") {
        const extra = makeStep(fresh());
        c.steps[extra.id] = extra;
        stage.stepIds.unshift(extra.id);
      }
      if (kind === "removeStep" && ids.length > 1) {
        delete c.steps[step.id];
        drop(step.id);
        c.roadmap.links = links.filter((l) => l.from !== step.id && l.to !== step.id);
      }
      if (kind === "moveStep") {
        drop(step.id);
        stage.stepIds.push(step.id);
      }
      if (kind === "title") c.roadmap.title = fresh();
      if (kind === "addStage") stages.push({ id: newId(), title: fresh(), stepIds: [] });
      if (kind === "removeStage" && stages.length > 1) {
        stages.splice(stages.indexOf(stage), 1);
        stages[0]!.stepIds.push(...stage.stepIds);
      }
      if (kind === "link") {
        // Always from a smaller to a larger id, which cannot form a circle.
        const [from, to] = [step.id, ids[y % ids.length]!].sort() as [string, string];
        if (from !== to && !links.some((l) => l.from === from && l.to === to))
          links.push({ from, to, kind: x % 2 ? "requires" : "helps" });
      }
      if (kind === "outcome") c.roadmap.outcomes.splice(y % 3, x % 2, fresh());
      if (c.roadmap.outcomes.length > 15) c.roadmap.outcomes.length = 15;
    }
  });
const edits = fc.array(editArbitrary, { maxLength: 8 });

describe("combine, for any edits", () => {
  it("changes nothing when only one side changed", () =>
    fc.assert(
      fc.asyncProperty(edits, async (list) => {
        const { base } = await start();
        const changed = await apply(base, list);
        for (const [ours, theirs] of [
          [changed, base],
          [base, changed],
          [changed, changed],
        ] as const) {
          const { content, open } = await combine(base, ours, theirs);
          expect(open).toEqual([]);
          expect(sameContent(content, changed)).toBe(true);
        }
      }),
      { numRuns: 200 },
    ));
  it("gives a valid roadmap and loses no added or edited text without a clash", () =>
    fc.assert(
      fc.asyncProperty(edits, edits, async (mine, yours) => {
        const { base } = await start();
        const [ours, theirs] = [await apply(base, mine), await apply(base, yours)];
        const { content, open } = await combine(base, ours, theirs);
        expect(Roadmap.safeParse(content.roadmap).error).toBeUndefined();
        expect(await contentProblems(content)).toEqual([]);
        const text = (c: unknown) => JSON.stringify(c);
        const texts = (c: Content) => new Set(text(c).match(/new \d+\b/g));
        const [before, result, waiting] = [texts(base), texts(content), text(open)];
        for (const side of [ours, theirs])
          for (const t of texts(side))
            if (!before.has(t) && !result.has(t))
              expect(new RegExp(`${t}\\b`).test(waiting), `${t} disappeared`).toBe(true);
      }),
      { numRuns: 500 },
    ));
  it("never has clashes when both sides change different steps", () =>
    fc.assert(
      fc.asyncProperty(fc.nat(2), fc.nat(2), async (x, y) => {
        const { base, steps } = await start();
        const [one, two] = [steps[0], steps[1]];
        const ours = await edit(base, (c) => {
          c.steps[one.id]!.blocks[x] = textBlock("mine", one.blocks[x]!.id);
        });
        const theirs = await edit(base, (c) => {
          c.steps[two.id]!.blocks.splice(y, 0, textBlock("yours"));
        });
        const { content, open } = await combine(base, ours, theirs);
        expect(open).toEqual([]);
        expect(bodies(content, one.id)[x]).toBe("mine");
        expect(bodies(content, two.id)[y]).toBe("yours");
      }),
    ));
});
