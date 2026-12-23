import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import type { JobClock, ModelProcess } from "@mindroads/host";
import type { JobTick } from "./generated/JobTick.ts";
import type { ModelReady } from "./generated/ModelReady.ts";

/** The only file that talks to Tauri. */
export const inDesktopApp = isTauri();

const channel = <T>(onMessage: (message: T) => void) => {
  const c = new Channel<T>();
  c.onmessage = onMessage;
  return c;
};

export const model: ModelProcess = {
  list: () => invoke<string[]>("model_list"),
  start: ({ model: name, contextTokens }) =>
    invoke<ModelReady>("model_start", { model: name, contextTokens }),
  chat: async (body, onEvent) => {
    let failure: Error | undefined;
    await invoke("model_chat", {
      body,
      onEvent: channel<string>((event) => {
        try {
          onEvent(event);
        } catch (error) {
          failure ??= error instanceof Error ? error : new Error(String(error));
        }
      }),
    });
    if (failure) throw failure;
  },
  stop: () => invoke("model_stop"),
};

export const jobClock: JobClock = {
  run: ({ everyMs, ticks }, onTick) =>
    invoke("job_ticks", { everyMs, ticks, onTick: channel<JobTick>(onTick) }),
};
