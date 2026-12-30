import type { Exercise } from "@mindroads/format";

/** Numbers that look random but are the same for the same seed. */
const dice = (seed: string) => {
  let h = 0x811c9dc5;
  for (const c of seed) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    h ^= h >>> 15;
    return (h >>> 0) / 2 ** 32;
  };
};
/** The old places in their new order. */
const mixed = (count: number, roll: () => number): number[] => {
  const places = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i -= 1) {
    const j = Math.floor(roll() * (i + 1));
    [places[i], places[j]] = [places[j]!, places[i]!];
  }
  return places;
};
/** "All of the above" makes no sense in another place. */
const POINTS_AT_OTHERS = /\babove\b|\bci-dessus\b|\bovan\b|\boben\b|\banterior/i;

/** The same question with its parts in other places, so that nobody learns "the second one". */
export const changed = (e: Exercise, seed: string): Exercise => {
  const roll = dice(seed);
  switch (e.kind) {
    case "choice": {
      const { options } = e.data;
      // True or false, yes or no: people expect them in their usual order.
      if (options.length < 3 || options.some((o) => POINTS_AT_OTHERS.test(o))) return e;
      const places = mixed(options.length, roll);
      return {
        ...e,
        data: { options: places.map((i) => options[i]!) },
        answer: { correct: e.answer.correct.map((i) => places.indexOf(i)).sort((a, b) => a - b) },
      };
    }
    case "order": {
      const places = mixed(e.data.items.length, roll);
      return {
        ...e,
        data: { items: places.map((i) => e.data.items[i]!) },
        answer: { order: e.answer.order.map((i) => places.indexOf(i)) },
      };
    }
    case "match": {
      const left = mixed(e.data.left.length, roll);
      const right = mixed(e.data.right.length, roll);
      return {
        ...e,
        data: {
          left: left.map((i) => e.data.left[i]!),
          right: right.map((i) => e.data.right[i]!),
        },
        answer: {
          pairs: e.answer.pairs.map(([l, r]): [number, number] => [
            left.indexOf(l),
            right.indexOf(r),
          ]),
        },
      };
    }
    default:
      return e;
  }
};
