import type { Drawable } from "@mindroads/format";
import type { Subject } from "./project.ts";

/** What a model may ask for: everything it can draw in the format, and the two of sketch.ts. */
export type PictureKind = Drawable | "sketch" | "cells";

/** What each kind is good for, in the words the writer reads when it chooses. */
export const GOOD_FOR = {
  sketch:
    "things that have a place, a shape or a size, seen from above or from the side: points, lines, areas and circles that lie in, on or beside each other",
  cells:
    "a grid with a value in every cell, such as the pixels of an image or a raster, a matrix or a board, with zones drawn over it",
  flow: "a process or a decision, in order",
  concept_map: "how several ideas depend on each other",
  mindmap: "one idea and its parts",
  sequence: "who says or sends what to whom, in order",
  timeline: "events in time",
  compare_table: "two to four things next to each other, by the same questions",
  plot: "one quantity that depends on another",
  formula: "a rule with symbols",
  code: "code that the learner has to read",
  keyboard: "keys on a piano",
  fretboard: "fingers on a guitar or another string instrument",
  music: "a melody or a rhythm that the learner can play back",
} as const satisfies Record<PictureKind, string>;

const EVERYWHERE = [
  "sketch",
  "cells",
  "flow",
  "concept_map",
  "mindmap",
  "sequence",
  "timeline",
  "compare_table",
] as const;
/**
 * A model that is asked for a piano in a lesson about maps draws one. So it is never offered what
 * its subject has no use for. Snippets already show the code in lessons about programming.
 */
const PICTURES_FOR: Record<Subject, readonly PictureKind[]> = {
  programming: EVERYWHERE,
  language: EVERYWHERE.filter((x) => x !== "sketch" && x !== "cells"),
  maths_science: [...EVERYWHERE, "plot", "formula", "code"],
  music: [...EVERYWHERE, "keyboard", "fretboard", "music"],
  craft: [...EVERYWHERE, "plot"],
  knowledge: [...EVERYWHERE, "plot"],
};

const KEYS = /\b(?:piano|keyboard|organ|harpsichord|synth\w*|accordion|clavier|klavier|teclado)\b/i;
const STRINGS =
  /\b(?:guitar\w*|guitare|gitarre|bass|ukulele|banjo|mandolin\w*|violin\w*|violon|viola|cello)\b/i;
/** The neck of a guitar helps nobody who learns the piano. */
export const picturesFor = (subject: Subject, about = ""): readonly PictureKind[] => {
  const [keys, strings] = [KEYS.test(about), STRINGS.test(about)];
  const wrong = keys === strings ? null : keys ? "fretboard" : "keyboard";
  return PICTURES_FOR[subject].filter((x) => x !== wrong);
};

/** Both are boxes with lines. Two of them in one lesson look the same and say the same. */
export const isBoxes = (type: string) => type === "concept_map" || type === "mindmap";
