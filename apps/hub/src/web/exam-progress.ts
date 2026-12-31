import type { Id } from "@mindroads/format";
import { Sittings, type Sitting } from "@mindroads/learning";
import { useMemo, useSyncExternalStore } from "react";

/** What a reader answered in old exams. Like all progress it never leaves this browser (hard rule 5). */
const keyOf = (roadmap: Id) => `mindroads.exams.${roadmap}`;
/** A browser gives only a few megabytes. */
const MOST = 200;
const listeners = new Set<() => void>();
/** For a browser that keeps nothing. */
const here = new Map<Id, string>();
const stored = (roadmap: Id) => {
  try {
    return localStorage.getItem(keyOf(roadmap)) ?? here.get(roadmap) ?? "";
  } catch {
    return here.get(roadmap) ?? "";
  }
};
const listOf = (text: string): Sitting[] => {
  try {
    return Sittings.parse(JSON.parse(text)).list;
  } catch {
    return [];
  }
};
export const keepSitting = (roadmap: Id, sitting: Sitting) => {
  const list = listOf(stored(roadmap));
  const next = [...list.filter((s) => s.id !== sitting.id), sitting].slice(-MOST);
  const text = JSON.stringify({ version: 1, roadmap, list: next });
  here.set(roadmap, text);
  try {
    localStorage.setItem(keyOf(roadmap), text);
  } catch {
    // It stays until the page is closed.
  }
  for (const listener of listeners) listener();
};
/** Null on the server, and until the page is awake. */
export const useSittings = (roadmap: Id): Sitting[] | null => {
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
  return useMemo(() => (text === null ? null : listOf(text)), [text]);
};
