/** How much help a learner gets, and in which order (SPEC 6.2 and 6.9). */
export const HELP_STYLES = ["coach", "balanced", "show"] as const;
export type HelpStyle = (typeof HELP_STYLES)[number];

export interface Tried {
  /** Hints that the question has, and that were opened. */
  hints: number;
  opened: number;
  /** Answers that were given. */
  tries: number;
  right: boolean;
}
export interface Help {
  /** How many hints can be opened now. */
  hints: number;
  answer: boolean;
}

/**
 * Coach: one hint after the other, and the answer after a real try and all hints. Balanced: one
 * hint, then the answer. Show: everything at once. Alone: nothing before the try.
 */
export const helpFor = (style: HelpStyle | "alone", t: Tried): Help => {
  const next = Math.min(t.hints, t.opened + 1);
  switch (style) {
    case "coach":
      return { hints: next, answer: t.right || (t.tries > 0 && t.opened >= t.hints) };
    case "balanced":
      return { hints: Math.min(1, t.hints), answer: t.right || t.tries > 0 || t.opened > 0 };
    case "show":
      return { hints: t.hints, answer: true };
    case "alone":
      return { hints: 0, answer: t.tries > 0 };
  }
};
