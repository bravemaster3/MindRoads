import {
  contentOf,
  isReady,
  newForAssistant,
  newProject,
  nextInLine,
  nextJob,
  plannedSteps,
  projectOf,
  readProject,
  rebase,
  runJob,
  type Job,
  type Material,
  type Project,
  type Request,
} from "@mindroads/engine";
import { newId, type Content, type Id } from "@mindroads/format";
import { generateJson } from "@mindroads/providers";
import { patient } from "@mindroads/retrieval";
import { useMemo, useSyncExternalStore } from "react";
import { documents, inDesktopApp, model, pageFetcher } from "../host.ts";
import { removeExams } from "./exams.ts";
import {
  chooseCode,
  askToCompare,
  askWord,
  chooseClickIn,
  dropTold,
  dropWord,
  choose,
  dropCode,
  isFirst,
  loadAsides,
  lookAt,
  nextPiece,
  removeAsides,
  retryKept,
  type CodeWish,
  type TellWish,
  type WordWish,
} from "./asides.ts";
import { learnSpeed, usable } from "./models.ts";
import { beginSorting, endSorting, nextToSort, removeSorting, sortingsLoaded } from "./sortings.ts";

/**
 * Makes roadmaps, one job at a time, and saves after each one. It lives outside React, so it goes
 * on while the learner is on another page.
 */
interface MakerState {
  loaded: boolean;
  projects: Project[];
  /** The part of each project that can be learned already. */
  contents: Record<Id, Content>;
  running: Id | null;
  job: Job | null;
  /** The file of the model that works now, once it is ready. */
  model: string | null;
  /** A translation or a snippet that is being made, for the roadmap in "running". */
  aside: {
    kind: "texts" | "terms" | "code" | "word" | "tell" | "sort";
    done: number;
    total: number;
  } | null;
  /** The roadmap that the learner put before the others. */
  ahead: Id | null;
  /** What stopped the work, in the words of the computer. */
  problem: { project: Id; reason: string } | null;
  /** Milliseconds for each step that was made since the app opened. */
  paces: number[];
}

const VERSION = "0.0.0";
const KIND = "project";
let state: MakerState = {
  loaded: !inDesktopApp,
  projects: [],
  contents: {},
  running: null,
  job: null,
  model: null,
  aside: null,
  ahead: null,
  problem: null,
  paces: [],
};
const listeners = new Set<() => void>();
const change = (next: Partial<MakerState>) => {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
};
export const useMaker = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );

/** Signs of life. Apart from the rest, because it changes many times a second. */
interface Pulse {
  since: number;
  words: number;
  loading: boolean;
}
let pulse: Pulse = { since: 0, words: 0, loading: false };
const watchers = new Set<() => void>();
const beat = (next: Partial<Pulse>) => {
  pulse = { ...pulse, ...next };
  for (const watcher of watchers) watcher();
};
export const usePulse = () =>
  useSyncExternalStore(
    (watcher) => {
      watchers.add(watcher);
      return () => watchers.delete(watcher);
    },
    () => pulse,
  );

const find = (id: Id) => state.projects.find((p) => p.id === id);
/**
 * Roadmaps that were not made here, as they would be if they were. The first change makes one of
 * them a project of its own. Until then nothing is saved.
 */
const offered = new Map<Id, Project>();
/** One of the two is there while a roadmap is being made, and then its content is not. */
export const useProjectOf = (content: Content | undefined, project: Project | undefined) =>
  useMemo(() => {
    if (project || !inDesktopApp || !content) return project;
    const made = projectOf(content);
    offered.set(made.id, made);
    return made;
  }, [content, project]);
export const useChangeable = (content: Content, project: Project | undefined) =>
  useProjectOf(content, project);
let saving: Promise<unknown> = Promise.resolve();
const keep = async (project: Project) => {
  // At once, so that the next change starts from this one.
  change({
    projects: find(project.id)
      ? state.projects.map((p) => (p.id === project.id ? project : p))
      : [project, ...state.projects],
  });
  // One after the other, so that an older version never overwrites a newer one.
  const saved = saving.then(() => documents.put(KIND, project.id, JSON.stringify(project)));
  saving = saved.catch(() => undefined);
  const content = await contentOf(project, VERSION);
  if (find(project.id) === project) {
    const { [project.id]: _, ...others } = state.contents;
    change({ contents: content ? { ...others, [project.id]: content } : others });
  }
  await saved;
};

const load = async () => {
  const projects = (await documents.list(KIND))
    .flatMap((text) => readProject(text) ?? [])
    // Ids begin with the time.
    .sort((a, b) => (a.id < b.id ? 1 : -1));
  await loadAsides().catch(() => undefined);
  await sortingsLoaded;
  const contents: Record<Id, Content> = {};
  for (const p of projects) {
    // One damaged project must not hide the others.
    const content = await contentOf(p, VERSION).catch(() => null);
    if (content) contents[p.id] = content;
  }
  change({ loaded: true, projects, contents });
  // What was not finished when the app closed goes on by itself.
  void work();
};
if (inDesktopApp) void load().catch(() => change({ loaded: true }));

/** Raised when the learner pauses, so that a late answer is not kept. */
let turn = 0;
let modelInUse: string | null = null;

/** The same question with the same seed gets the same answer, so another attempt needs another. */
let luck = 0;
const services = {
  fetcher: patient(pageFetcher),
  ask: async (request: Parameters<typeof generateJson>[1]) => {
    const file = modelInUse;
    const { value, timings } = await generateJson(
      model,
      { ...request, seed: (request.seed ?? 1) + luck },
      (text) => {
        const words = text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
        if (words !== pulse.words) beat({ words });
      },
    );
    if (file) learnSpeed(file, timings);
    return value;
  },
};

/** Stops the model at once. The job of this moment is lost, and begins again later. */
const interrupt = async () => {
  turn += 1;
  modelInUse = null;
  change({ running: null, job: null, aside: null, model: null });
  // This also frees the memory.
  await model.stop();
};

/** The job that broke last. Only the same one twice in a row stops the work. */
let broken: string | null = null;

/** Works through everything that waits, one job at a time, until nothing is left. */
const work = async () => {
  if (state.running) return;
  const mine = (turn += 1);
  let started = 0;
  let id: Id | null = null;
  /** False when the learner stopped it while the model was loading. */
  const load = async (file: string) => {
    if (modelInUse === file) return true;
    beat({ loading: true });
    await model.start({ model: file, contextTokens: 16_384 });
    if (mine !== turn) {
      // Paused while it was loading, and nobody else needs a model.
      if (!state.running) await model.stop();
      return false;
    }
    modelInUse = file;
    change({ model: file });
    beat({ loading: false });
    return true;
  };
  try {
    for (;;) {
      const line = nextInLine(state.projects, { running: id, ahead: state.ahead });
      // Nobody waits for the exam questions, so every lesson goes before them.
      const piece =
        nextPiece(state.projects, state.contents) ?? (line ? null : nextToSort(state.projects));
      if (piece) {
        const { roadmap, kind, done, total } = piece;
        id = roadmap;
        // The time for a lesson would count this too.
        started = 0;
        beat({ since: performance.now(), words: 0, loading: false });
        change({ running: id, job: null, aside: { kind, done, total } });
        const file = await usable(piece.model ?? modelInUse ?? "");
        if (mine !== turn || !(await load(file))) return;
        const save = await piece.run(services, file);
        if (mine !== turn) return;
        broken = null;
        await save();
        if (mine !== turn) return;
        continue;
      }
      const project = line;
      const job = project && nextJob(project);
      if (!project || !job) break;
      if (project.id !== id) started = 0;
      id = project.id;
      beat({ since: performance.now(), words: 0, loading: false });
      change({ running: id, job, aside: null });
      if (job.kind !== "search" && modelInUse !== project.model) {
        beat({ loading: true });
        // Its own model may have been removed, or the roadmap came from another computer.
        const file = await usable(project.model);
        if (file !== project.model) {
          await keep({ ...(find(id) ?? project), model: file });
          if (mine !== turn) return;
          continue;
        }
        if (!(await load(file))) return;
      }
      if (job.kind === "write") started = performance.now();
      const result = await runJob(project, job, services);
      if (mine !== turn) return;
      broken = null;
      // The learner may have changed something meanwhile.
      await keep(rebase(project, find(id) ?? project, result));
      if (mine !== turn) return;
      if ("step" in job && started && isReady(result, job.step)) {
        change({ paces: [...state.paces, performance.now() - started].slice(-6) });
        started = 0;
      }
    }
    await interrupt();
  } catch (error) {
    if (mine !== turn) return;
    const job = id + JSON.stringify([state.job, state.aside]);
    await interrupt().catch(() => undefined);
    // The model program goes away now and then. Nobody should find a whole line waiting for that
    // in the morning, so it is started again and the job gets one more try.
    if (broken !== job) {
      broken = job;
      void work();
      return;
    }
    broken = null;
    if (id)
      change({
        problem: { project: id, reason: error instanceof Error ? error.message : String(error) },
      });
  }
};

/** The learner wants this one to go on. It waits in line, or takes the next free moment. */
export const run = async (id: Id, first = false) => {
  luck = Math.floor(Math.random() * 1_000_000);
  change({ problem: null, ...(first ? { ahead: id } : {}) });
  await edit(id, (p) => ({ ...p, paused: false }));
  void work();
};
/** Stops one roadmap. The others in line go on. */
export const pause = async (id: Id) => {
  const saved = edit(id, (p) => ({ ...p, paused: true }));
  if (state.running === id) await interrupt();
  await saved;
  void work();
};
/** Changes a roadmap whose job of this moment is no longer wanted. */
export const editNow = async (id: Id, act: (p: Project) => Project) => {
  if (state.running === id) await interrupt();
  await edit(id, act);
  void work();
};

/** The page that is open. What it needs in another language is made first. */
export const follow = (page: Parameters<typeof lookAt>[0]) => {
  lookAt(page);
  if (inDesktopApp && state.loaded && !state.problem) void work();
};
/** Reads a roadmap in another language, or with null in its own. */
export const readIn = async (roadmap: Id, language: string | null) => {
  choose(roadmap, language);
  change({ problem: null });
  // The part that is being translated is no longer wanted.
  await leaveTexts(roadmap);
  void work();
};
const leaveTexts = async (roadmap: Id) => {
  const kind = state.aside?.kind;
  if (state.running === roadmap && (kind === "texts" || kind === "terms")) await interrupt();
};
/** The language of a click on a word. Null turns it off. */
export const translateClicksInto = async (language: string | null) => {
  chooseClickIn(language);
  change({ problem: null });
  const kind = state.aside?.kind;
  if (kind === "terms" || kind === "word") await interrupt();
  void work();
};
export const compare = async (wish: TellWish) => {
  // An answer to what the learner said before is no longer wanted.
  await leaveTold(wish.block, false);
  askToCompare(wish);
  change({ problem: null });
  void work();
};
export const leaveTold = async (block: Id, goOn = true) => {
  dropTold(block);
  if (state.aside?.kind === "tell") await interrupt();
  if (goOn) void work();
};
export const explain = (wish: WordWish) => {
  askWord(wish);
  change({ problem: null });
  void work();
};
export const leaveWord = async (wish: WordWish) => {
  dropWord(wish);
  if (state.aside?.kind === "word") await interrupt();
  void work();
};
export const translateAgain = async (roadmap: Id) => {
  await retryKept(roadmap);
  resume();
};
export const showCodeIn = async (...wish: Parameters<typeof chooseCode>) => {
  const [{ roadmap }] = wish;
  const busy = state.running === roadmap && state.aside?.kind === "code";
  chooseCode(...wish);
  change({ problem: null });
  if (busy) await interrupt();
  void work();
};
export const leaveCode = async (wish: CodeWish) => {
  const first = isFirst(wish);
  dropCode(wish);
  if (first && state.aside?.kind === "code") await interrupt();
  void work();
};
/** The model of this computer finds the lesson of each exam question, when it has nothing else. */
export const sortHere = async (project: Project) => {
  // A roadmap that came from elsewhere becomes one that can be changed.
  await edit(project.id, (p) => ({ ...p }));
  await beginSorting(project.id, "model");
  resume();
};
export const stopSorting = async (roadmap: Id) => {
  const busy = state.running === roadmap && state.aside?.kind === "sort";
  if (busy) await interrupt();
  await endSorting(roadmap);
  if (busy) void work();
};
/** After the work stopped by itself. A roadmap that the learner paused stays paused. */
export const resume = () => {
  change({ problem: null });
  void work();
};

/** A short try after a download. It never gets in the way of a roadmap that is being made. */
export const tryModel = async (file: string) => {
  if (state.running) return;
  const mine = (turn += 1);
  const stop = () => (mine === turn ? model.stop() : undefined);
  try {
    await model.start({ model: file, contextTokens: 4096 });
    if (mine !== turn) return;
    const line = "A voltage divider lowers a voltage in proportion to its two resistors. ";
    const { timings } = await generateJson(model, {
      messages: [{ role: "user", content: `${line.repeat(60)}\nExplain this in 150 words.` }],
      schema: {
        type: "object",
        properties: { text: { type: "string" } },
        required: ["text"],
        additionalProperties: false,
      },
      maxTokens: 600,
    });
    learnSpeed(file, timings);
  } finally {
    await stop();
  }
};

export const create = async (
  request: Request,
  modelName: string,
  given: Material[] = [],
  /** Their own assistant plans and writes it. */
  byAssistant = false,
): Promise<Id> => {
  const project = byAssistant
    ? newForAssistant(newId(), request, modelName, given)
    : newProject(newId(), request, modelName, undefined, given);
  await keep(project);
  void work();
  return project.id;
};
/** As it is at this moment, for what is not on a page. */
export const projectNow = find;
export const projectsNow = () => state.projects;
export const edit = async (id: Id, act: (p: Project) => Project) => {
  const project = find(id) ?? offered.get(id);
  if (project) await keep(act(project));
};
export const removeProject = async (id: Id) => {
  if (state.running === id) await interrupt();
  await saving;
  await documents.remove(KIND, id);
  await removeAsides(id).catch(() => undefined);
  await removeExams(id).catch(() => undefined);
  await documents.remove("check", id).catch(() => undefined);
  await removeSorting(id).catch(() => undefined);
  const { [id]: _, ...contents } = state.contents;
  change({ projects: state.projects.filter((p) => p.id !== id), contents });
  void work();
};
/** The next one after the step that is being written now. */
export const writeNext = (id: Id, step: Id) => edit(id, (p) => ({ ...p, first: step }));

export const minutesFor = ({ paces }: MakerState, steps: number): number | null =>
  paces.length === 0
    ? null
    : Math.max(1, Math.round((steps * paces.reduce((a, b) => a + b, 0)) / paces.length / 60_000));
export const minutesLeft = (maker: MakerState, p: Project): number | null => {
  const left = plannedSteps(p).filter((s) => !isReady(p, s.id) && !p.failed[s.id]).length;
  return minutesFor(maker, left);
};
