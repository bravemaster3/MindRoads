import {
  homesOf,
  paperOf,
  type Material,
  type Paper,
  type PaperQuestion,
  type Project,
} from "@mindroads/engine";
import { patient } from "@mindroads/retrieval";
import type { Id } from "@mindroads/format";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { documents, inDesktopApp, pageFetcher } from "../host.ts";
import { drawnPictures, takeFile } from "./files.ts";

// This file must never import what the learner answered, such as exams.ts. The assistant sees it.

/** Papers that were added for practice only. The plan of a roadmap never sees them. */
const PAPER = "paper";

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
  /** By paper. Null until somebody opens the exams, because they are large. */
  pictures: Record<Id, Pictured> | null;
  /** Papers whose pictures are being fetched. */
  fetching: number;
}
let state: State = { loaded: !inDesktopApp, added: [], pictures: null, fetching: 0 };
const listeners = new Set<() => void>();
const change = (next: Partial<State>) => {
  state = { ...state, ...next };
  for (const tell of listeners) tell();
};

export const readable = <T>(
  texts: readonly string[],
  read: (value: unknown) => T | undefined,
): T[] =>
  texts.flatMap((text) => {
    try {
      return read(JSON.parse(text)) ?? [];
    } catch {
      return [];
    }
  });
const load = async () => {
  const papers = await documents.list(PAPER);
  change({
    loaded: true,
    added: readable(papers, (x) => {
      const { roadmap, material } = x as Partial<Added>;
      return roadmap && typeof material?.text === "string" ? { roadmap, material } : undefined;
    }),
  });
};
export const whenPapersCome = inDesktopApp
  ? load().catch(() => change({ loaded: true }))
  : Promise.resolve();
export const arePapersLoaded = () => state.loaded;

let saving: Promise<unknown> = Promise.resolve();
const later = (act: () => Promise<unknown>) => {
  saving = saving.then(act).catch(() => undefined);
};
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
export const removePapers = async (roadmap: Id) => {
  const mine = state.added.filter((x) => x.roadmap === roadmap);
  change({ added: state.added.filter((x) => x.roadmap !== roadmap) });
  await loadPictures();
  const drawn = Object.values(state.pictures ?? {}).filter((x) => x.roadmap === roadmap);
  change({
    pictures: Object.fromEntries(
      Object.entries(state.pictures ?? {}).filter(([, x]) => x.roadmap !== roadmap),
    ),
  });
  await saving;
  await Promise.all([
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
  const { added, loaded, fetching } = usePaperStore();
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

/** Reading a paper takes a moment, so each is read once. */
const read = new WeakMap<Material, Paper>();
const readPaper = (m: Material): Paper => {
  const paper = read.get(m) ?? paperOf(m);
  read.set(m, paper);
  return paper;
};
const papersOf = (roadmap: Id, materials: readonly Material[] = [], added = state.added) => [
  ...materials.filter((m) => m.kind === "exam").map((m) => ({ ...readPaper(m), added: false })),
  ...added
    .filter((x) => x.roadmap === roadmap)
    .map((x) => ({ ...readPaper(x.material), added: true })),
];
const drawn = (papers: readonly OwnPaper[], pictures: State["pictures"]): OwnPaper[] =>
  papers.map((p) => {
    const images = pictures?.[p.id]?.images;
    if (!images) return p;
    const questions = p.questions.map((q) => (images[q.at] ? { ...q, images: images[q.at]! } : q));
    return { ...p, questions };
  });
export type OwnQuestion = PaperQuestion & { images?: string[] };
export type OwnPaper = Omit<Paper, "questions"> & { added: boolean; questions: OwnQuestion[] };
export type Question = OwnQuestion & { paper: Id };
export const questionsOf = (papers: readonly OwnPaper[]): Question[] =>
  papers.flatMap((p) => p.questions.map((q) => ({ ...q, paper: p.id })));
/** With their pictures, for the copy online. */
export const papersWithPictures = async (
  roadmap: Id,
  materials: readonly Material[] | undefined,
): Promise<OwnPaper[]> => {
  await loadPictures();
  return drawn(papersOf(roadmap, materials), state.pictures);
};
/** For the assistant, outside of the pages. */
export const questionsNow = (project: Project): Question[] =>
  questionsOf(papersOf(project.id, project.materials));

export const usePaperStore = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
export const usePapers = (roadmap: Id, project: Project | undefined) => {
  const { loaded, added, pictures } = usePaperStore();
  const materials = project?.materials;
  const known = useMemo(() => papersOf(roadmap, materials, added), [materials, added, roadmap]);
  const papers = useMemo(() => drawn(known, pictures), [known, pictures]);
  return { loaded, papers };
};
