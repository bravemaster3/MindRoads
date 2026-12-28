import type { Id } from "@mindroads/format";

export interface Stop {
  id: Id;
  title: string;
  /** The steps that come first. */
  needs: readonly Id[];
}

/**
 * Where to go after a step: what it opens, then what follows it, then what was left out before it.
 * A step whose own needs are not finished comes only when there is nothing else.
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
  return ready.find((s) => from !== undefined && s.needs.includes(from)) ?? ready[0] ?? open[0];
};
