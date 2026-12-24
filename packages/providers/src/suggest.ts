import type { Computer } from "@mindroads/host";

/** What a model takes and how fast it was on the computer where the list was measured. */
export interface Needs {
  gigabytes: number;
  /** Parts of words per second. */
  reads: number;
  writes: number;
}
export interface ListedModel {
  id: string;
  name: string;
  file: string;
  /** Size of the download in bytes. */
  size: number;
  /** Place in our own evaluation. Higher is better. */
  quality: number;
  graphics: Needs;
  processor: Needs;
}
export interface Speed {
  reads: number;
  writes: number;
}
export interface Fit {
  model: ListedModel;
  installed: boolean;
  /** Where it would run. Null when it is too large for this computer. */
  place: "graphics" | "processor" | null;
  /** There is room for it now, with everything else that is open. */
  freeNow: boolean;
  diskOk: boolean;
  /** For one lesson. A guess until the model has run here. */
  seconds: number;
  measured: boolean;
}

const GB = 1024 ** 3;
/** The system and a browser need this much of the memory. */
const RESERVE = 3.5 * GB;
/** The model program leaves this much of a card free. */
const MARGIN = 1 * GB;
/** On a Mac the graphics part may use about two thirds of the memory. */
const SHARED = 0.66;
/** The list was measured on a strong computer with 20 threads. Others get a careful guess. */
const THREADS = 20;
const CARD = 0.6;
/** What it takes to write, check and draw one lesson. */
const READ = 6500;
const WRITTEN = 2400;
/** Slower than this is no fun to wait for. */
export const PATIENCE = 6 * 60;
const DISK_LEFT = 2e9;

export const fitOf = (
  model: ListedModel,
  computer: Computer,
  installed: readonly string[],
  speeds: Readonly<Record<string, Speed>>,
): Fit => {
  const onCard = model.graphics.gigabytes * GB + MARGIN;
  const inMemory = model.processor.gigabytes * GB;
  const card = computer.graphics.reduce((a, b) => (b.total > a.total ? b : a), {
    name: "",
    total: 0,
    free: 0,
  });
  const place =
    card.total >= onCard ||
    (computer.sharedMemory &&
      inMemory <= Math.min(computer.memoryTotal * SHARED, computer.memoryTotal - RESERVE))
      ? "graphics"
      : inMemory <= computer.memoryTotal - RESERVE
        ? "processor"
        : null;
  const freeNow =
    place === "graphics" && !computer.sharedMemory
      ? card.free >= onCard
      : computer.memoryFree >= inMemory;
  const measured = speeds[model.file];
  const guess = place === "graphics" ? CARD : Math.min(1, computer.threads / THREADS);
  const listed = model[place ?? "processor"];
  const speed = measured ?? { reads: listed.reads * guess, writes: listed.writes * guess };
  const here = installed.includes(model.file);
  return {
    model,
    installed: here,
    place: computer.supported ? place : null,
    freeNow,
    diskOk: here || computer.diskFree === null || computer.diskFree >= model.size + DISK_LEFT,
    seconds: READ / speed.reads + WRITTEN / speed.writes,
    measured: measured !== undefined,
  };
};

const best = (fits: Fit[]) =>
  fits.reduce<Fit | null>((a, b) => (a && a.model.quality >= b.model.quality ? a : b), null);

/**
 * The best model that is quick enough and has room now. `later` is a better one that would have
 * room with other programs closed.
 */
export const suggest = (all: readonly Fit[]): { now: Fit | null; later: Fit | null } => {
  const possible = all.filter((f) => f.place !== null && f.diskOk);
  const quick = possible.filter((f) => f.seconds <= PATIENCE);
  // Slow is better than nothing, and then the quickest one is the kindest.
  const pool = quick.length
    ? quick
    : [...possible].sort((a, b) => a.seconds - b.seconds).slice(0, 1);
  const now = best(pool.filter((f) => f.freeNow));
  const top = best(pool);
  return { now, later: top !== now ? top : null };
};
