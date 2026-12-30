import type { Content, Id } from "@mindroads/format";
import {
  HELP_STYLES,
  Learner,
  answering,
  doingAgain,
  finishing,
  newLearner,
  opening,
  openSchedule,
  readLearner,
  type Answer,
  type HelpStyle,
  type Schedule,
} from "@mindroads/learning";
import { useSyncExternalStore } from "react";
import { documents, inDesktopApp } from "../host.ts";
import { stepsInOrder } from "./library.ts";
import { nextAfter, type Stop } from "./next.ts";

/**
 * What this learner did. It never goes into a roadmap or a file (hard rule 5). The app keeps it in
 * its database, one document for each roadmap. In a browser it stays in the browser.
 */
interface Habits {
  version: 1;
  /** The roadmap used last. */
  last?: Id;
  help: HelpStyle;
  /** For the review of one day. */
  minutes: number;
}
export const REVIEW_MINUTES = [5, 10, 15, 20] as const;
export interface Progress {
  loaded: boolean;
  learners: Record<Id, Learner>;
  habits: Habits;
  /** Roadmap to finished steps, the latest one last. */
  done: Record<Id, Id[]>;
  /** Steps that were opened. */
  open: Record<Id, number>;
  last: Id | undefined;
}

const KIND = "learner";
const HABITS = "habits";
/** Where a browser keeps it, and where the app kept the little it knew before. */
const KEY = "mindroads.learner";
const BEFORE = "mindroads.progress";
const isRecord = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);
const stored = (key: string): Record<string, unknown> | null => {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    return isRecord(value) ? value : null;
  } catch {
    // Unreadable progress must not stop anybody from learning.
    return null;
  }
};

const habitsFrom = (x: unknown): Habits => {
  const { last, help, minutes } = isRecord(x) ? x : {};
  return {
    version: 1,
    ...(typeof last === "string" ? { last } : {}),
    help: HELP_STYLES.find((s) => s === help) ?? "coach",
    minutes: REVIEW_MINUTES.find((m) => m === minutes) ?? 10,
  };
};
/** What an earlier version of the app remembered: which steps are finished, and not when. */
const fromBefore = (now: Date): { learners: Learner[]; habits: Habits } => {
  const old = stored(BEFORE);
  const done = isRecord(old?.["done"]) ? old["done"] : {};
  const open = isRecord(old?.["open"]) ? Object.keys(old["open"]) : [];
  const learners = Object.entries(done).flatMap(([roadmap, steps]) => {
    if (!Array.isArray(steps)) return [];
    const learner = steps
      .filter((s): s is string => typeof s === "string")
      // Nobody knows which roadmap an opened step was in, and nothing depends on it.
      .reduce((l, step) => finishing(l, step, now), { ...newLearner(roadmap), opened: open });
    const checked = Learner.safeParse(learner);
    return checked.success ? [checked.data] : [];
  });
  return { learners, habits: habitsFrom(old) };
};

const withViews = (learners: Record<Id, Learner>, habits: Habits) => ({
  learners,
  habits,
  done: Object.fromEntries(
    Object.values(learners).map((l) => [l.roadmap, l.done.map((d) => d.step)]),
  ),
  open: Object.fromEntries(Object.values(learners).flatMap((l) => l.opened.map((id) => [id, 1]))),
  last: habits.last,
});
let state: Progress = { loaded: false, ...withViews({}, habitsFrom(null)) };
let schedule: Schedule | null = null;
const listeners = new Set<() => void>();
const show = (learners: Record<Id, Learner>, habits: Habits, loaded = state.loaded) => {
  state = { loaded, ...withViews(learners, habits) };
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

/** One after the other, so that an older version never overwrites a newer one. */
let saving: Promise<unknown> = Promise.resolve();
const put = (kind: string, id: string, value: unknown) => {
  const text = JSON.stringify(value);
  // A store that is full or blocked: progress then lasts until the window closes.
  saving = saving.then(() => documents.put(kind, id, text)).catch(() => undefined);
};
const keep = (learner: Learner | null, habits: Habits) => {
  show(learner ? { ...state.learners, [learner.roadmap]: learner } : state.learners, habits);
  if (inDesktopApp) {
    if (learner) put(KIND, learner.roadmap, learner);
    put(HABITS, HABITS, habits);
    return;
  }
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({ learners: Object.values(state.learners), habits: state.habits }),
    );
  } catch {
    // As above.
  }
};

const load = async () => {
  schedule = await openSchedule();
  const byRoadmap = (all: Learner[]) => Object.fromEntries(all.map((l) => [l.roadmap, l]));
  const readable = (texts: string[]) => texts.flatMap((text) => readLearner(text) ?? []);
  if (!inDesktopApp) {
    const saved = stored(KEY);
    const list = Array.isArray(saved?.["learners"]) ? saved["learners"] : [];
    const old = saved ? null : fromBefore(new Date());
    return show(
      byRoadmap(old?.learners ?? readable(list.map((x) => JSON.stringify(x)))),
      old?.habits ?? habitsFrom(saved?.["habits"]),
      true,
    );
  }
  const [learners, [habits]] = await Promise.all([documents.list(KIND), documents.list(HABITS)]);
  if (learners.length > 0 || habits !== undefined)
    return show(byRoadmap(readable(learners)), habitsFrom(habits && JSON.parse(habits)), true);
  // The first time. The old record stays where it was.
  const old = fromBefore(new Date());
  show(byRoadmap(old.learners), old.habits, true);
  for (const learner of old.learners) put(KIND, learner.roadmap, learner);
  if (old.learners.length > 0) put(HABITS, HABITS, old.habits);
};
void load().catch(() => show(state.learners, state.habits, true));

export const learnerOf = ({ learners }: Pick<Progress, "learners">, roadmap: Id) =>
  learners[roadmap] ?? newLearner(roadmap);
const act = (roadmap: Id, change: (l: Learner) => Learner) =>
  keep(change(learnerOf(state, roadmap)), { ...state.habits, last: roadmap });

export const openStep = (roadmap: Id, step: Id) => act(roadmap, (l) => opening(l, step));
/** The learner knows it already, or wants to do it again. */
export const setDone = (roadmap: Id, step: Id, done: boolean) =>
  act(roadmap, (l) => (done ? finishing(l, step, new Date(), true) : doingAgain(l, step)));
export const finishStep = (roadmap: Id, step: Id) =>
  act(roadmap, (l) => finishing(l, step, new Date()));

/** The first try at a question. It decides when the question comes back. */
export const answered = (
  roadmap: Id,
  { sure, ...answer }: Omit<Answer, "at" | "sure"> & { sure?: Answer["sure"] | undefined },
) => {
  const by = schedule;
  if (!by) return;
  const full = { ...answer, ...(sure ? { sure } : {}), at: new Date().toISOString() };
  // A review of one roadmap does not make it the one that the learner is working on.
  keep(answering(learnerOf(state, roadmap), full, by), state.habits);
};
export const keepAlone = (roadmap: Id, stage: Id, result: { right: number; total: number }) =>
  act(roadmap, (l) => ({
    ...l,
    alone: [...l.alone, { stage, at: new Date().toISOString(), ...result }],
  }));
export const setHabits = (next: Partial<Pick<Habits, "help" | "minutes">>) =>
  keep(null, { ...state.habits, ...next });

export const stopsOf = (content: Content): Stop[] =>
  stepsInOrder(content).map(({ step: { id, title } }) => ({
    id,
    title,
    needs: content.roadmap.links.flatMap((l) =>
      l.kind === "requires" && l.to === id ? [l.from] : [],
    ),
  }));
/** Goes on from the step that was finished last. */
export const nextOf = (roadmap: Id, stops: readonly Stop[], progress: Progress) => {
  const done = progress.done[roadmap] ?? [];
  return nextAfter(stops, new Set(done), done.at(-1));
};
export const nextStep = (content: Content, progress: Progress) => {
  const next = nextOf(content.roadmap.id, stopsOf(content), progress);
  return next && stepsInOrder(content).find(({ step }) => step.id === next.id);
};
export const doneCount = (content: Content, progress: Progress) =>
  (progress.done[content.roadmap.id] ?? []).filter((id) => Object.hasOwn(content.steps, id)).length;
