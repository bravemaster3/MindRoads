/** Helpers for lists whose items have a stable id. */

/** Ids that changed place, not counting shifts caused by items added, removed or moved around them. */
export const movedIds = (before: readonly string[], after: readonly string[]): Set<string> => {
  const place = new Map(before.map((id, i) => [id, i]));
  const common = after.filter((id) => place.has(id));
  // The longest run that kept its order stays. Everything else moved.
  const best: { length: number; previous: number }[] = [];
  let last = -1;
  common.forEach((id, i) => {
    best[i] = { length: 1, previous: -1 };
    for (let j = 0; j < i; j += 1)
      if (place.get(common[j]!)! < place.get(id)! && best[j]!.length >= best[i].length)
        best[i] = { length: best[j]!.length + 1, previous: j };
    if (last < 0 || best[i].length > best[last]!.length) last = i;
  });
  const moved = new Set(common);
  for (let i = last; i >= 0; i = best[i]!.previous) moved.delete(common[i]!);
  return moved;
};

/**
 * Combines the order of two edited lists. `kept` says which ids survive. An id that only one side
 * has goes behind the item it followed there.
 */
export const mergeOrder = (
  base: readonly string[],
  ours: readonly string[],
  theirs: readonly string[],
  kept: (id: string) => boolean,
): { order: string[]; bothMoved: boolean } => {
  const [inBase, inOurs, inTheirs] = [new Set(base), new Set(ours), new Set(theirs)];
  const common = (list: readonly string[]) =>
    list.filter((id) => inBase.has(id) && inOurs.has(id) && inTheirs.has(id)).join(" ");
  const oursMoved = common(ours) !== common(base);
  const theirsMoved = common(theirs) !== common(base);
  const [lead, other] = theirsMoved && !oursMoved ? [theirs, ours] : [ours, theirs];
  const order = lead.filter(kept);
  const placed = new Set(order);
  other.forEach((id, i) => {
    if (placed.has(id) || !kept(id)) return;
    let after = i - 1;
    while (after >= 0 && !placed.has(other[after]!)) after -= 1;
    order.splice(after < 0 ? 0 : order.indexOf(other[after]!) + 1, 0, id);
    placed.add(id);
  });
  return { order, bothMoved: oursMoved && theirsMoved && common(ours) !== common(theirs) };
};
