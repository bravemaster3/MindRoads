/**
 * Everything the TypeScript side may ask of the computer it runs on (SPEC 4.4). Only abilities
 * that exist are listed. Secrets and file dialogs join when their phase builds them.
 */
export interface FetchedPage {
  /** Address after redirects. */
  url: string;
  contentType: string;
  body: string;
  fetchedAt: string;
}

/** Hands a file to the hub and opens the page there, in the browser of the learner. */
export interface HubLink {
  send(hub: string, file: Uint8Array): Promise<void>;
}

export interface PageFetcher {
  fetchPage(url: string, signal?: AbortSignal): Promise<FetchedPage>;
  /** The bytes of a file, such as a PDF. */
  fetchFile?(url: string, signal?: AbortSignal): Promise<Uint8Array>;
}

export interface ModelStartOptions {
  /** Name from list(). The page never names a path or a program. */
  model: string;
  contextTokens: number;
}

export interface ModelProcess {
  list(): Promise<string[]>;
  start(options: ModelStartOptions): Promise<{ loadMs: number }>;
  /** Sends one chat completion body. Calls back with each raw JSON event. */
  chat(body: unknown, onEvent: (json: string) => void): Promise<void>;
  stop(): Promise<void>;
}

/** What the computer has, and what is free of it now. Sizes in bytes. */
export interface Computer {
  memoryTotal: number;
  memoryFree: number;
  diskFree: number | null;
  threads: number;
  /** The graphics card uses the memory of the computer. */
  sharedMemory: boolean;
  /** Cards with memory of their own. */
  graphics: { name: string; total: number; free: number }[];
  /** There is a ready model program for this kind of computer. */
  supported: boolean;
}

export interface ModelLibrary {
  scan(): Promise<Computer>;
  /** Downloads a model by its id in the list of the app. Goes on where it stopped. */
  install(
    id: string,
    onProgress: (p: { stage: "download" | "check"; done: number; total: number }) => void,
  ): Promise<void>;
  /** Makes the running install end with the error "stopped". */
  stopInstall(): Promise<void>;
  remove(id: string): Promise<void>;
}

/** Small documents by kind and id. Each one is written whole, or not at all. */
export interface DocumentStore {
  list(kind: string): Promise<string[]>;
  put(kind: string, id: string, value: string): Promise<void>;
  remove(kind: string, id: string): Promise<void>;
}

export interface JobTick {
  sequence: number;
  /** Milliseconds since the job started, measured by the core. */
  elapsedMs: number;
}

export interface JobClock {
  /** Wakes the caller from the core, because hidden windows slow down page timers. */
  run(options: { everyMs: number; ticks: number }, onTick: (tick: JobTick) => void): Promise<void>;
}

/** The model answered, but the answer is of no use. Asking again may help. */
export class UnusableAnswerError extends Error {
  override name = "UnusableAnswerError";
}

export class NetworkGuardError extends Error {
  override name = "NetworkGuardError";
}
