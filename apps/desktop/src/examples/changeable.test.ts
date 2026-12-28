import {
  contentOf,
  isFinished,
  nextJob,
  projectOf,
  rewriteAll,
  wishFor,
  worthRewriting,
} from "@mindroads/engine";
import { expect, it } from "vitest";
import { examples } from "./index.ts";

it.each(Object.entries(examples))("%s is the same after it became changeable", async (_, make) => {
  const original = await make();
  const project = projectOf(original);
  expect(isFinished(project)).toBe(true);
  expect(nextJob(project)).toBeNull();
  // Its keyboards and long texts were chosen by somebody.
  expect(worthRewriting(project)).toBeNull();
  expect(rewriteAll(project).wishes).toEqual({});
  const again = (await contentOf(project, "1"))!;
  expect(again.steps).toEqual(original.steps);
  expect(again.roadmap.stages).toEqual(original.roadmap.stages);
  expect(again.roadmap.tags).toEqual(original.roadmap.tags);
  expect(new Set(again.roadmap.links.map((l) => JSON.stringify(l)))).toEqual(
    new Set(original.roadmap.links.map((l) => JSON.stringify(l))),
  );
});

it("keeps links that only help, and writes a step again when asked", async () => {
  const original = await examples.piano();
  const [from, , to] = original.roadmap.stages.flatMap((s) => s.stepIds);
  const link = { from: from!, to: to!, kind: "helps" as const };
  const links = [...original.roadmap.links.filter((l) => l.from !== from || l.to !== to), link];
  const project = projectOf({ ...original, roadmap: { ...original.roadmap, links } });
  expect((await contentOf(project, "1"))!.roadmap.links).toContainEqual(link);
  expect(nextJob(wishFor(project, to!, "Simpler"))).toEqual({ kind: "improve", step: to });
});
