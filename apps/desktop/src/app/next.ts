import type { Content, Id } from "@mindroads/format";

/**
 * The number of each step. It follows the plan, also while only some of its lessons are written, so
 * that lesson 18 stays lesson 18.
 */
export const numbersOf = (
  content: Pick<Content, "roadmap">,
  plan: readonly { id: Id }[] | undefined,
): ReadonlyMap<Id, number> =>
  new Map(
    (plan?.length ? plan.map((s) => s.id) : content.roadmap.stages.flatMap((s) => s.stepIds)).map(
      (id, i) => [id, i + 1],
    ),
  );

export interface Stop {
  id: Id;
  title: string;
  /** The steps that come first. */
  needs: readonly Id[];
}

/** The one with the next number, whether it is finished or not. Nothing comes after the last. */
export const following = <T extends { id: Id }>(stops: readonly T[], from: Id): T | undefined => {
  const at = stops.findIndex((s) => s.id === from);
  return at < 0 ? undefined : stops[at + 1];
};

/**
 * What to learn now, for the learner who does not choose: what follows in the order of the numbers
 * and is not finished, then what was left out before it. A step whose own needs are not finished comes only when there is nothing else.
 */
export const nextAfter = (
  /** In the order of the roadmap. */
  stops: readonly Stop[],
  done: ReadonlySet<Id>,
  from?: Id,
): Stop | undefined => {
  const at = stops.findIndex((s) => s.id === from);
  const open = [...stops.slice(at + 1), ...stops.slice(0, at + 1)].filter(
    (s) => s.id !== from && !done.has(s.id),
  );
  const known = new Set(stops.map((s) => s.id));
  // A step that is being left counts as finished, or nothing that builds on it could follow.
  const ready = open.filter((s) =>
    s.needs.every((id) => id === from || done.has(id) || !known.has(id)),
  );
  return ready[0] ?? open[0];
};
