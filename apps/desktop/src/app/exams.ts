import type { Project } from "@mindroads/engine";
import type { Id } from "@mindroads/format";
import { Sittings, type Sitting } from "@mindroads/learning";
import { useSyncExternalStore } from "react";
import { documents, inDesktopApp } from "../host.ts";
import { readable, removePapers, usePapers } from "./papers.ts";

/** What the learner answered. It never goes into a roadmap or a file (hard rule 5). */
const SITTINGS = "sittings";
interface State {
  loaded: boolean;
  sittings: Record<Id, Sitting[]>;
}
let state: State = { loaded: !inDesktopApp, sittings: {} };
const listeners = new Set<() => void>();
const change = (next: Partial<State>) => {
  state = { ...state, ...next };
  for (const tell of listeners) tell();
};

const load = async () => {
  const sat = await documents.list(SITTINGS);
  change({
    loaded: true,
    sittings: Object.fromEntries(
      readable(sat, (x) => Sittings.safeParse(x).data).map((x) => [x.roadmap, x.list]),
    ),
  });
};
if (inDesktopApp) void load().catch(() => change({ loaded: true }));

let saving: Promise<unknown> = Promise.resolve();
const later = (act: () => Promise<unknown>) => {
  saving = saving.then(act).catch(() => undefined);
};
const keep = (roadmap: Id, list: Sitting[]) => {
  change({ sittings: { ...state.sittings, [roadmap]: list } });
  const text = JSON.stringify({ version: 1, roadmap, list });
  later(() => documents.put(SITTINGS, roadmap, text));
};
export const keepSitting = (roadmap: Id, sitting: Sitting) => {
  const list = state.sittings[roadmap] ?? [];
  const known = list.some((s) => s.id === sitting.id);
  keep(roadmap, known ? list.map((s) => (s.id === sitting.id ? sitting : s)) : [...list, sitting]);
};
export const dropSitting = (roadmap: Id, id: Id) =>
  keep(
    roadmap,
    (state.sittings[roadmap] ?? []).filter((s) => s.id !== id),
  );

/** With its roadmap. */
export const removeExams = async (roadmap: Id) => {
  const { [roadmap]: _, ...sittings } = state.sittings;
  change({ sittings });
  await saving;
  await Promise.all([documents.remove(SITTINGS, roadmap), removePapers(roadmap)]);
};

const NONE: Sitting[] = [];
export const useExams = (roadmap: Id, project: Project | undefined) => {
  const { loaded, sittings } = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
  const papers = usePapers(roadmap, project);
  return {
    loaded: loaded && papers.loaded,
    papers: papers.papers,
    sittings: sittings[roadmap] ?? NONE,
  };
};
