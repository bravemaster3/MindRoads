import type { Block, Id } from "@mindroads/format";
import type { Learner } from "./learner.ts";
import { canReview } from "./review.ts";

export const MOST_ALONE = 6;
/**
 * The questions for a check without help at the end of a stage: some of every step, and in each
 * step first the ones that went wrong the last time.
 */
export const aloneQuestions = (
  steps: readonly { id: Id; blocks: readonly Block[] }[],
  learner: Learner,
): { step: Id; block: Id }[] => {
  const last = new Map(learner.answers.map((a) => [a.block, a.right]));
  const rank = (b: Block) => (last.get(b.id) === false ? 0 : last.has(b.id) ? 2 : 1);
  const rows = steps.map((s) =>
    s.blocks
      .filter(canReview)
      .toSorted((a, b) => rank(a) - rank(b))
      .map((b) => ({ step: s.id, block: b.id })),
  );
  const longest = Math.max(0, ...rows.map((r) => r.length));
  const picked = Array.from({ length: longest }, (_, i) =>
    rows.flatMap((r) => (r[i] ? [r[i]] : [])),
  )
    .flat()
    .slice(0, MOST_ALONE);
  // In the order of the roadmap, so that one thing leads to the next.
  return rows.flat().filter((x) => picked.includes(x));
};
