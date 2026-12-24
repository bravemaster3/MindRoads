import type { Content, Id } from "@mindroads/format";
import { useSyncExternalStore } from "react";
import { stepsInOrder } from "./library.ts";

/**
 * What this learner did. It never goes into a roadmap or a file (hard rule 5). It moves to the
 * learning package and the database with Phase 3.
 */
interface Progress {
  /** Roadmap to finished steps. */
  done: Record<Id, Id[]>;
  /** Step to the number of open blocks. */
  open: Record<Id, number>;
  /** The roadmap used last. */
  last?: Id;
}
const KEY = "mindroads.progress";
const isRecord = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);
const read = (): Progress => {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (isRecord(value) && isRecord(value["done"]) && isRecord(value["open"]))
      return value as unknown as Progress;
  } catch {
    // Unreadable progress must not stop anybody from learning.
  }
  return { done: {}, open: {} };
};

let state = read();
const listeners = new Set<() => void>();
const change = (next: Progress) => {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // A full or blocked store: progress then lasts until the window closes.
  }
  for (const listener of listeners) listener();
};
export const useProgress = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );

export const openBlocks = (roadmap: Id, step: Id, count: number) =>
  change({ ...state, last: roadmap, open: { ...state.open, [step]: count } });
export const finishStep = (roadmap: Id, step: Id) =>
  change({
    ...state,
    last: roadmap,
    done: { ...state.done, [roadmap]: [...new Set([...(state.done[roadmap] ?? []), step])] },
  });

/** The learner knows it already, or wants to do it again. */
export const setDone = (roadmap: Id, step: Id, done: boolean) => {
  const others = (state.done[roadmap] ?? []).filter((id) => id !== step);
  change({
    ...state,
    last: roadmap,
    done: { ...state.done, [roadmap]: done ? [...others, step] : others },
  });
};

/** The first step in order that is not finished. */
export const nextStep = (content: Content, progress: Progress) => {
  const done = new Set(progress.done[content.roadmap.id]);
  return stepsInOrder(content).find(({ step }) => !done.has(step.id));
};
export const doneCount = (content: Content, progress: Progress) =>
  (progress.done[content.roadmap.id] ?? []).filter((id) => Object.hasOwn(content.steps, id)).length;
