/**
 * Everything the TypeScript side may ask of the computer it runs on (SPEC 4.4). Only abilities
 * that exist are listed. Storage, secrets and file dialogs join when their phase builds them.
 */
export interface FetchedPage {
  /** Address after redirects. */
  url: string;
  contentType: string;
  body: string;
  fetchedAt: string;
}

export interface PageFetcher {
  fetchPage(url: string, signal?: AbortSignal): Promise<FetchedPage>;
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

export interface JobTick {
  sequence: number;
  /** Milliseconds since the job started, measured by the core. */
  elapsedMs: number;
}

export interface JobClock {
  /** Wakes the caller from the core, because hidden windows slow down page timers. */
  run(options: { everyMs: number; ticks: number }, onTick: (tick: JobTick) => void): Promise<void>;
}

export class NetworkGuardError extends Error {
  override name = "NetworkGuardError";
}
