import {
  SORT_BATCH,
  newSorting,
  questionsLeft,
  readSorting,
  sortInto,
  sortWithModel,
  type GivenHome,
  type Project,
  type Sorting,
} from "@mindroads/engine";
import type { Id } from "@mindroads/format";
import { useSyncExternalStore } from "react";
import { documents, inDesktopApp } from "../host.ts";
import type { Piece } from "./asides.ts";
import { nameOf } from "./models.ts";
import { arePapersLoaded, questionsNow, whenPapersCome } from "./papers.ts";

// This file must never import what the learner did, such as exams.ts. The assistant sees it.

/** Where the questions of old exams belong. A model here or the learner's assistant sorts them. */
const KIND = "sorting";
let state: Record<Id, Sorting> = {};
const listeners = new Set<() => void>();
const change = (next: Record<Id, Sorting>) => {
  state = next;
  for (const listener of listeners) listener();
};
export const useSortings = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
export const sortingsNow = () => state;

const load = async () => {
  const saved = (await documents.list(KIND)).flatMap((text) => readSorting(text) ?? []);
  change(Object.fromEntries(saved.map((s) => [s.roadmap, s])));
};
/** Both are needed before a model can go on with what was not done when the app closed. */
export const sortingsLoaded: Promise<unknown> = inDesktopApp
  ? Promise.all([load().catch(() => undefined), whenPapersCome])
  : Promise.resolve();

let saving: Promise<unknown> = Promise.resolve();
const keep = async (sorting: Sorting) => {
  change({ ...state, [sorting.roadmap]: sorting });
  const saved = saving.then(() => documents.put(KIND, sorting.roadmap, JSON.stringify(sorting)));
  saving = saved.catch(() => undefined);
  await saved;
};
/** What was sorted before stays, whoever did it. */
export const beginSorting = (roadmap: Id, who: Sorting["with"]) =>
  keep(newSorting(roadmap, who, state[roadmap]));
export const endSorting = async (roadmap: Id) => {
  const sorting = state[roadmap];
  if (sorting) await keep({ ...sorting, open: false });
};
/** With its roadmap. */
export const removeSorting = async (roadmap: Id) => {
  const { [roadmap]: _, ...others } = state;
  change(others);
  await saving;
  await documents.remove(KIND, roadmap);
};

export const saveHomes = async (project: Project, by: string, homes: readonly GivenHome[]) => {
  const sorting = state[project.id];
  if (!sorting) return { problems: homes.map(() => "This roadmap is gone."), left: 0 };
  const questions = questionsNow(project);
  const { sorting: next, problems } = sortInto(sorting, project, questions, homes, by);
  await keep(next);
  return { problems, left: questionsLeft(next, project, questions).size };
};

/** The next few questions for the model of this computer. */
export const nextToSort = (projects: readonly Project[]): Piece | null => {
  if (!arePapersLoaded()) return null;
  for (const project of projects) {
    const sorting = state[project.id];
    if (!sorting?.open || sorting.with !== "model") continue;
    const all = questionsNow(project);
    const left = questionsLeft(sorting, project, all);
    if (left.size === 0) continue;
    const total = questionsLeft(undefined, project, all).size;
    return {
      roadmap: project.id,
      kind: "sort",
      done: total - left.size,
      total,
      model: project.model,
      run: async (services, model) => {
        const homes = await sortWithModel(
          project,
          [...left.values()].slice(0, SORT_BATCH),
          services,
        );
        return async () => {
          await saveHomes(project, nameOf(model), homes);
        };
      },
    };
  }
  return null;
};
