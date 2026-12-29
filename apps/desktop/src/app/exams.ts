import {
  homesOf,
  paperOf,
  papersIn,
  type Material,
  type Paper,
  type PaperQuestion,
  type Project,
} from "@mindroads/engine";
import { patient } from "@mindroads/retrieval";
import type { Id } from "@mindroads/format";
import { Sittings, type Sitting } from "@mindroads/learning";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { documents, inDesktopApp, pageFetcher } from "../host.ts";
import { drawnPictures, takeFile } from "./files.ts";

/** Papers that were added for practice only. The plan of a roadmap never sees them. */
const PAPER = "paper";
/** What the learner answered. It never goes into a roadmap or a file (hard rule 5). */
const SITTINGS = "sittings";

/** The pictures of a paper, cut out of its file. Like the paper they stay on this computer. */
const PICTURES = "pictures";

interface Pictured {
  roadmap: Id;
  paper: Id;
  /** By the place of the question. */
  images: Record<number, string[]>;
}
interface Added {
  roadmap: Id;
  material: Material;
}
interface State {
  loaded: boolean;
  added: Added[];
  sittings: Record<Id, Sitting[]>;
  /** By paper. Null until somebody opens the exams, because they are large. */
  pictures: Record<Id, Pictured> | null;
  /** Papers whose pictures are being fetched. */
  fetching: number;
}
let state: State = { loaded: !inDesktopApp, added: [], sittings: {}, pictures: null, fetching: 0 };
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
  const { [id]: _, ...pictures } = state.pictures ?? {};
  change({
    added: state.added.filter((x) => x.material.id !== id),
    pictures: state.pictures && pictures,
  });
  later(() => documents.remove(PAPER, id));
  later(() => documents.remove(PICTURES, id));
};
/** With its roadmap. */
export const removeExams = async (roadmap: Id) => {
  const mine = state.added.filter((x) => x.roadmap === roadmap);
  const { [roadmap]: _, ...sittings } = state.sittings;
  change({ added: state.added.filter((x) => x.roadmap !== roadmap), sittings });
  await loadPictures();
  const drawn = Object.values(state.pictures ?? {}).filter((x) => x.roadmap === roadmap);
  change({
    pictures: Object.fromEntries(
      Object.entries(state.pictures ?? {}).filter(([, x]) => x.roadmap !== roadmap),
    ),
  });
  await saving;
  await Promise.all([
    documents.remove(SITTINGS, roadmap),
    ...drawn.map((x) => documents.remove(PICTURES, x.paper)),
    ...mine.map((x) => documents.remove(PAPER, x.material.id)),
  ]);
};

const fetcher = patient(pageFetcher);
let looking: Promise<unknown> = Promise.resolve();
/** Tried once each time the app is open. Without a connection the paper still has its words. */
const looked = new Set<Id>();
const lookFor = async (roadmap: Id, m: Pick<Material, "id" | "url" | "text">) => {
  try {
    const bytes = takeFile(m.url ?? m.id) ?? (m.url ? await fetcher.fetchFile?.(m.url) : undefined);
    if (!bytes) return;
    const found = await drawnPictures(bytes);
    const homes = homesOf(m.text, found);
    const images: Pictured["images"] = {};
    homes.forEach((at, i) => {
      if (at !== null) (images[at] ??= []).push(found[i]!.image);
    });
    const pictured = { roadmap, paper: m.id, images };
    change({ pictures: { ...state.pictures, [m.id]: pictured } });
    later(() => documents.put(PICTURES, m.id, JSON.stringify({ version: 1, ...pictured })));
  } catch {
    // The question says that a picture is missing, and links to the paper.
  } finally {
    change({ fetching: state.fetching - 1 });
  }
};
let kept: Promise<void> | null = null;
const loadPictures = () =>
  (kept ??= documents.list(PICTURES).then(
    (texts) => {
      const all = readable(texts, (x) => {
        const { roadmap, paper, images } = x as Partial<Pictured>;
        return roadmap && paper && images ? { roadmap, paper, images } : undefined;
      });
      change({ pictures: Object.fromEntries(all.map((x) => [x.paper, x])) });
    },
    () => change({ pictures: {} }),
  ));
/** One paper after the other: a site gives them for free. */
const gatherPictures = async (roadmap: Id, papers: readonly Material[]) => {
  await loadPictures();
  const open = papers.filter((m) => !state.pictures?.[m.id] && !looked.has(m.id));
  if (open.length === 0) return;
  open.forEach((m) => looked.add(m.id));
  change({ fetching: state.fetching + open.length });
  for (const m of open) looking = looking.then(() => lookFor(roadmap, m));
};
/** For the page of the exams: the pictures come while the learner looks around. */
export const usePictures = (roadmap: Id, project: Project | undefined) => {
  const { added, loaded, fetching } = useStore();
  const materials = project?.materials;
  useEffect(() => {
    if (!loaded || !inDesktopApp) return;
    void gatherPictures(roadmap, [
      ...(materials ?? []).filter((m) => m.kind === "exam"),
      ...added.filter((x) => x.roadmap === roadmap).map((x) => x.material),
    ]);
  }, [roadmap, materials, added, loaded]);
  return fetching;
};

const NONE: Sitting[] = [];
export type OwnQuestion = PaperQuestion & { images?: string[] };
export type OwnPaper = Omit<Paper, "questions"> & { added: boolean; questions: OwnQuestion[] };
const useStore = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
export const useExams = (roadmap: Id, project: Project | undefined) => {
  const { loaded, added, sittings, pictures } = useStore();
  const materials = project?.materials;
  // Reading a paper takes a moment, so it is not done again with each answer.
  const read = useMemo(
    () => [
      ...(materials ? papersIn({ materials }) : []).map((p) => ({ ...p, added: false })),
      ...added
        .filter((x) => x.roadmap === roadmap)
        .map((x) => ({ ...paperOf(x.material), added: true })),
    ],
    [materials, added, roadmap],
  );
  const papers = useMemo(
    () =>
      read.map((p): OwnPaper => {
        const images = pictures?.[p.id]?.images;
        return images
          ? {
              ...p,
              questions: p.questions.map((q) =>
                images[q.at] ? { ...q, images: images[q.at]! } : q,
              ),
            }
          : p;
      }),
    [read, pictures],
  );
  return { loaded, papers, sittings: sittings[roadmap] ?? NONE };
};
