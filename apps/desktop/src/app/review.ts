import type { Content, Id } from "@mindroads/format";
import { aloneQuestions, type Course } from "@mindroads/learning";
import { useMemo } from "react";
import type { Entry } from "./library.ts";
import { learnerOf, useProgress, type Progress } from "./progress.ts";

/** Every roadmap that somebody learned something from. */
export const useCourses = (entries: readonly Entry[]): Course[] => {
  const progress = useProgress();
  return useMemo(
    () =>
      entries.flatMap(({ content }) => {
        const learner = progress.learners[content.roadmap.id];
        return learner ? [{ learner, steps: content.steps }] : [];
      }),
    [entries, progress],
  );
};

export interface AloneCheck {
  id: Id;
  title: string;
  questions: { step: Id; block: Id }[];
  /** The last result, if there is one. */
  last: { right: number; total: number } | undefined;
}
/** The stages that are finished, each with its check without help. */
export const aloneChecks = (content: Content, progress: Progress): AloneCheck[] => {
  const learner = learnerOf(progress, content.roadmap.id);
  const done = new Set(learner.done.map((d) => d.step));
  return content.roadmap.stages.flatMap(({ id, title, stepIds }) => {
    if (!stepIds.every((step) => done.has(step))) return [];
    const questions = aloneQuestions(
      stepIds.map((step) => content.steps[step]!),
      learner,
    );
    // One question says nothing about a whole stage.
    if (questions.length < 2) return [];
    return [{ id, title, questions, last: learner.alone.findLast((a) => a.stage === id) }];
  });
};
