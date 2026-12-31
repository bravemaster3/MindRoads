import { expect, it } from "vitest";
import { makeContent, makeStep } from "../../format/src/testing.ts";
import { newProject, projectOf, renameRoadmap } from "./project.ts";

it("gives a roadmap the name that the learner typed", async () => {
  const p = projectOf(await makeContent([[makeStep("One")]]));
  expect(renameRoadmap(p, "  My course ").scope?.title).toBe("My course");
  expect(renameRoadmap(p, "x".repeat(200)).scope?.title).toHaveLength(160);
  expect(renameRoadmap(p, "  ")).toBe(p);
  const unplanned = newProject(p.id, p.request, "m");
  expect(renameRoadmap(unplanned, "Early")).toBe(unplanned);
});
