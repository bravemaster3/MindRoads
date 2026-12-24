import { z } from "zod";

/** A note with its octave, for example "C4" (middle C), "F#3" or "Bb2". */
export const Note = z.string().regex(/^[A-G][#b]?[0-8]$/, "must be a note such as C4 or F#3");
export type Note = z.infer<typeof Note>;

const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** The MIDI number: middle C is 60, and each half step adds one. */
export const midiOf = (note: Note): number => {
  const shift = note.includes("#") ? 1 : note.slice(1).includes("b") ? -1 : 0;
  return 12 * (Number(note.at(-1)) + 1) + STEPS[note[0]!]! + shift;
};
export const isBlackKey = (midi: number): boolean => [1, 3, 6, 8, 10].includes(midi % 12);
