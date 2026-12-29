import { paperOf, papersIn, type Material, type Paper, type Project } from "@mindroads/engine";
import type { Id } from "@mindroads/format";
import { Sittings, type Sitting } from "@mindroads/learning";
import { useMemo, useSyncExternalStore } from "react";
import { documents, inDesktopApp } from "../host.ts";

/** Papers that were added for practice only. The plan of a roadmap never sees them. */
const PAPER = "paper";
/** What the learner answered. It never goes into a roadmap or a file (hard rule 5). */
const SITTINGS = "sittings";

interface Added {
  roadmap: Id;
  material: Material;
}
interface State {
  loaded: boolean;
  added: Added[];
  sittings: Record<Id, Sitting[]>;
}
let state: State = { loaded: !inDesktopApp, added: [], sittings: {} };
const listeners = new Set<() => void>();
const change = (next: Partial<State>) => {
  state = { ...state, ...next };
  for (const tell of listeners) tell();
};

const readable = <T>(texts: readonly string[], read: (value: unknown) => T | undefined): T[] =>
  texts.flatMap((text) => {
    try {
      return read(JSON.parse(text)) ?? [];
    } catch {
      return [];
    }
  });
const load = async () => {
  const [papers, sat] = await Promise.all([documents.list(PAPER), documents.list(SITTINGS)]);
  change({
    loaded: true,
    added: readable(papers, (x) => {
      const { roadmap, material } = x as Partial<Added>;
      return roadmap && typeof material?.text === "string" ? { roadmap, material } : undefined;
    }),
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

export const addPapers = (roadmap: Id, given: readonly Material[]) => {
  change({ added: [...state.added, ...given.map((material) => ({ roadmap, material }))] });
  for (const material of given)
    later(() => documents.put(PAPER, material.id, JSON.stringify({ roadmap, material })));
};
export const dropPaper = (id: Id) => {
  change({ added: state.added.filter((x) => x.material.id !== id) });
  later(() => documents.remove(PAPER, id));
};
/** With its roadmap. */
export const removeExams = async (roadmap: Id) => {
  const mine = state.added.filter((x) => x.roadmap === roadmap);
  const { [roadmap]: _, ...sittings } = state.sittings;
  change({ added: state.added.filter((x) => x.roadmap !== roadmap), sittings });
  await saving;
  await Promise.all([
    documents.remove(SITTINGS, roadmap),
    ...mine.map((x) => documents.remove(PAPER, x.material.id)),
  ]);
};

const NONE: Sitting[] = [];
export type OwnPaper = Paper & { added: boolean };
export const useExams = (roadmap: Id, project: Project | undefined) => {
  const { loaded, added, sittings } = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
  const materials = project?.materials;
  // Reading a paper takes a moment, so it is not done again with each answer.
  const papers = useMemo(
    (): OwnPaper[] => [
      ...(materials ? papersIn({ materials }) : []).map((p) => ({ ...p, added: false })),
      ...added
        .filter((x) => x.roadmap === roadmap)
        .map((x) => ({ ...paperOf(x.material), added: true })),
    ],
    [materials, added, roadmap],
  );
  return { loaded, papers, sittings: sittings[roadmap] ?? NONE };
};
