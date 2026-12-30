import type { Id } from "@mindroads/format";
import { finishing, newLearner, opening, readLearner, type Learner } from "@mindroads/learning";
import { useMemo, useSyncExternalStore } from "react";

/**
 * What a reader did stays in this browser. No page or form of the hub ever sends it anywhere
 * (hard rule 5).
 */
const keyOf = (roadmap: Id) => `mindroads.learner.${roadmap}`;
const listeners = new Set<() => void>();
const stored = (roadmap: Id) => {
  try {
    return localStorage.getItem(keyOf(roadmap));
  } catch {
    return null;
  }
};
const change = (roadmap: Id, act: (l: Learner) => Learner) => {
  const now = readLearner(stored(roadmap) ?? "") ?? newLearner(roadmap);
  try {
    localStorage.setItem(keyOf(roadmap), JSON.stringify(act(now)));
  } catch {
    // A browser that keeps nothing can still be read in.
  }
  for (const listener of listeners) listener();
};
export const openLesson = (roadmap: Id, step: Id) => change(roadmap, (l) => opening(l, step));
export const finishLesson = (roadmap: Id, step: Id) =>
  change(roadmap, (l) => finishing(l, step, new Date()));

/** The finished lessons. Empty on the server, which does not know them. */
export const useDone = (roadmap: Id): readonly Id[] => {
  const text = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      window.addEventListener("storage", listener);
      return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", listener);
      };
    },
    () => stored(roadmap),
    () => null,
  );
  return useMemo(() => readLearner(text ?? "")?.done.map((d) => d.step) ?? [], [text]);
};
