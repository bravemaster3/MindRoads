import type { Computer } from "@mindroads/host";
import { fitOf, suggest, type Fit, type ListedModel, type Speed } from "@mindroads/providers";
import { useSyncExternalStore } from "react";
import { documents, inDesktopApp, model, modelLibrary } from "../host.ts";
import list from "../models.json";

/** Which models are here, which fit, and the download. Outside React, so a download goes on. */
interface ModelsState {
  /** Null until the first look at the computer is done. */
  computer: Computer | null;
  installed: string[];
  /** Measured here, by file name. */
  speeds: Record<string, Speed>;
  getting: {
    id: string;
    stage: "download" | "check" | "try";
    done: number;
    total: number;
    /** Bytes per second. */
    pace: number;
  } | null;
  problem: string | null;
}
const KIND = "speed";
let state: ModelsState = {
  computer: null,
  installed: [],
  speeds: {},
  getting: null,
  problem: null,
};
const listeners = new Set<() => void>();
const change = (next: Partial<ModelsState>) => {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
};
export const useModels = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );

export const hasModel = () => state.installed.length > 0;

export const LISTED: readonly ListedModel[] = list.models;
export const nameOf = (file: string) =>
  LISTED.find((m) => m.file === file)?.name ?? file.replace(/\.gguf$/, "");

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Looks at the computer again. A model that works right now fills the memory itself, so what is
 * free says nothing then.
 */
export const look = async (working: boolean) => {
  try {
    const [computer, installed, speeds] = await Promise.all([
      modelLibrary.scan(),
      model.list(),
      documents.list(KIND),
    ]);
    change({
      computer: working
        ? {
            ...computer,
            memoryFree: computer.memoryTotal,
            graphics: computer.graphics.map((g) => ({ ...g, free: g.total })),
          }
        : computer,
      installed,
      speeds: Object.fromEntries(
        speeds.map((text) => {
          const { file, reads, writes } = JSON.parse(text) as Speed & { file: string };
          return [file, { reads, writes }];
        }),
      ),
      problem: null,
    });
  } catch (error) {
    change({ problem: reasonOf(error) });
  }
};
if (inDesktopApp) void look(false);

export const fitsOf = ({ computer, installed, speeds }: ModelsState): Fit[] =>
  computer ? LISTED.map((m) => fitOf(m, computer, installed, speeds)) : [];

/** The model for a new roadmap: the best of those that are here. Files of the learner count too. */
export const choiceOf = (models: ModelsState): string | null => {
  const here = fitsOf(models).filter((f) => f.installed);
  const { now, later } = suggest(here);
  return (now ?? later)?.model.file ?? models.installed[0] ?? null;
};

/** This model if it is here, or else the best one that is. */
export const usable = async (file: string): Promise<string> => {
  const installed = await model.list();
  change({ installed });
  return installed.includes(file) ? file : (choiceOf(state) ?? file);
};

/** Every answer of a model shows how fast it is here. Short answers say too little. */
export const learnSpeed = (
  file: string,
  timings: {
    promptTokens?: number;
    promptPerSecond?: number;
    outputTokens?: number;
    outputPerSecond?: number;
  },
) => {
  const { promptTokens = 0, promptPerSecond, outputTokens = 0, outputPerSecond } = timings;
  if (promptTokens < 500 || outputTokens < 100 || !promptPerSecond || !outputPerSecond) return;
  const speed = { reads: promptPerSecond, writes: outputPerSecond };
  change({ speeds: { ...state.speeds, [file]: speed } });
  void documents.put(KIND, file, JSON.stringify({ file, ...speed })).catch(() => undefined);
};

/** Downloads a model and tries it, so that the learner knows how long a lesson takes here. */
export const get = async (id: string, tryIt: (file: string) => Promise<void>) => {
  if (state.getting) return;
  const listed = LISTED.find((m) => m.id === id);
  if (!listed) return;
  change({
    problem: null,
    getting: { id, stage: "download", done: 0, total: listed.size, pace: 0 },
  });
  let first: { at: number; done: number } | null = null;
  try {
    await modelLibrary.install(id, (p) => {
      first ??= { at: performance.now(), done: p.done };
      const seconds = (performance.now() - first.at) / 1000;
      const pace = seconds > 2 ? (p.done - first.done) / seconds : 0;
      if (state.getting) change({ getting: { id, ...p, pace } });
    });
    change({
      installed: await model.list(),
      getting: { id, stage: "try", done: 1, total: 1, pace: 0 },
    });
    // The model is here, also when trying it fails. Then the first roadmap tells the reason.
    await tryIt(listed.file).catch(() => undefined);
  } catch (error) {
    const reason = reasonOf(error);
    if (reason !== "stopped") change({ problem: reason });
  }
  change({ getting: null });
};
export const stopGetting = () => modelLibrary.stopInstall();
export const removeModel = async (id: string) => {
  try {
    await modelLibrary.remove(id);
    change({ installed: await model.list(), problem: null });
  } catch (error) {
    change({ problem: reasonOf(error) });
  }
};
