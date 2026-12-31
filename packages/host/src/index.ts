/**
 * Everything the TypeScript side may ask of the computer it runs on (SPEC 4.4). Only abilities
 * that exist are listed. File dialogs join when their phase builds them.
 */
export interface FetchedPage {
  /** Address after redirects. */
  url: string;
  contentType: string;
  body: string;
  fetchedAt: string;
}

export interface AppVersion {
  version: string;
  /** False for a copy that a developer runs from the source. */
  installed: boolean;
}
export interface NewVersion {
  version: string;
  /** Plain text from the release. */
  notes: string;
}
export interface UpdateProgress {
  done: number;
  /** 0 when it is not known. */
  total: number;
}
export interface Updater {
  version(): Promise<AppVersion>;
  /** Null when this is the newest one. */
  look(): Promise<NewVersion | null>;
  /** Downloads what was found. Throws when our own key did not sign it. */
  get(onProgress: (progress: UpdateProgress) => void): Promise<void>;
  /** Closes the app and opens the new version. */
  install(): Promise<void>;
}

/** The way in for the learner's own assistant. Off until they turn it on. */
export interface AssistantLink {
  /** Gives back the program that the assistant has to start. A second call replaces the first. */
  listen(onAsked: (asked: { id: number; line: string }) => void): Promise<string>;
  /** Adds the app to the settings of that assistant. False when it is not on this computer. */
  connect(name: "claude" | "codex"): Promise<boolean>;
  /**
   * Opens a window of Claude Code with this text written in it, by its own link. Nothing is sent
   * until the learner presses Enter there. False when this computer does not know such links yet.
   */
  open(text: string): Promise<boolean>;
  answer(id: number, text: string): Promise<void>;
  stop(): Promise<void>;
}

export interface HubPerson {
  name: string | null;
  email: string;
  /** Messages that were not read yet. */
  news: number;
}
/** What a reader on the hub would change in a lesson of this person. */
export interface HubWish {
  id: string;
  roadmap: string;
  step: string;
  author: string | null;
  body: string;
  date: string;
}
/** The key to the account stays in the key store of the system. This side never sees it. */
export interface HubLink {
  /** Without an account: hands a file over and opens the page there, in the browser. */
  send(hub: string, file: Uint8Array): Promise<void>;
  /** Opens the page to sign in, and gives back the code to compare. */
  connect(hub: string): Promise<string>;
  /** True once the person said yes there. Throws when it is too late. */
  connected(hub: string): Promise<boolean>;
  me(hub: string): Promise<HubPerson | null>;
  /** Puts a private copy online. Gives back the path of its page. */
  keep(hub: string, file: Uint8Array): Promise<string>;
  /** Puts the old exams of a kept roadmap beside it. */
  exams(hub: string, file: Uint8Array): Promise<void>;
  wishes(hub: string): Promise<HubWish[]>;
  /** The reader hears what became of it. */
  closeWish(hub: string, id: string, how: "done" | "declined"): Promise<void>;
  open(hub: string, path: string): Promise<void>;
  leave(hub: string): Promise<void>;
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
