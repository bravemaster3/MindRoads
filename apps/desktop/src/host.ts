import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import type {
  AssistantLink,
  DocumentStore,
  HubLink,
  HubPerson,
  HubWish,
  JobClock,
  ModelLibrary,
  ModelProcess,
  PageFetcher,
  Updater,
} from "@mindroads/host";
import type { AppVersion } from "./generated/AppVersion.ts";
import type { Asked } from "./generated/Asked.ts";
import type { Computer } from "./generated/Computer.ts";
import type { InstallProgress } from "./generated/InstallProgress.ts";
import type { JobTick } from "./generated/JobTick.ts";
import type { ModelReady } from "./generated/ModelReady.ts";
import type { NewVersion } from "./generated/NewVersion.ts";
import type { PageAnswer } from "./generated/PageAnswer.ts";
import type { UpdateProgress } from "./generated/UpdateProgress.ts";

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

export const modelLibrary: ModelLibrary = {
  scan: () => invoke<Computer>("computer_scan"),
  install: (id, onProgress) =>
    invoke("model_install", { id, onProgress: channel<InstallProgress>(onProgress) }),
  stopInstall: () => invoke("model_install_stop"),
  remove: (id) => invoke("model_remove", { id }),
};

export const jobClock: JobClock = {
  run: ({ everyMs, ticks }, onTick) =>
    invoke("job_ticks", { everyMs, ticks, onTick: channel<JobTick>(onTick) }),
};

export const documents: DocumentStore = {
  list: (kind) => invoke<string[]>("store_list", { kind }),
  put: (kind, id, value) => invoke("store_put", { kind, id, value }),
  remove: (kind, id) => invoke("store_remove", { kind, id }),
};

/** A link to the outside opens in the browser of the learner, never in the app itself. */
export const openLinksOutside = () => {
  if (!inDesktopApp) return;
  document.addEventListener("click", (e) => {
    const link = e.target instanceof Element ? e.target.closest("a[target=_blank]") : null;
    if (!(link instanceof HTMLAnchorElement)) return;
    e.preventDefault();
    void invoke("open_link", { url: link.href });
  });
};

export const assistantLink: AssistantLink = {
  listen: (onAsked) => invoke<string>("assistant_listen", { onAsked: channel<Asked>(onAsked) }),
  connect: (name) => invoke<boolean>("assistant_connect", { name }),
  open: (text) => invoke<boolean>("assistant_open", { text }),
  answer: (id, text) => invoke("assistant_answer", { id, text }),
  stop: () => invoke("assistant_stop"),
};

export const hubLink: HubLink = {
  send: (hub, file) => invoke("send_to_hub", file, { headers: { hub: new URL(hub).origin } }),
  connect: (hub) => invoke<string>("hub_connect", { hub }),
  connected: (hub) => invoke<boolean>("hub_connected", { hub }),
  me: (hub) => invoke<HubPerson | null>("hub_me", { hub }),
  keep: (hub, file) => invoke<string>("hub_keep", file, { headers: { hub: new URL(hub).origin } }),
  exams: (hub, file) => invoke("hub_exams", file, { headers: { hub: new URL(hub).origin } }),
  wishes: (hub) => invoke<HubWish[]>("hub_wishes", { hub }),
  closeWish: (hub, id, how) => invoke("hub_close_wish", { hub, id, how }),
  open: (hub, path) => invoke("hub_open", { hub, path }),
  leave: (hub) => invoke("hub_leave", { hub }),
};

export const pageFetcher: PageFetcher = {
  fetchPage: async (url) => ({
    ...(await invoke<PageAnswer>("fetch_page", { url })),
    fetchedAt: new Date().toISOString(),
  }),
  fetchFile: async (url) => new Uint8Array(await invoke<ArrayBuffer>("fetch_file", { url })),
};

export const updater: Updater = {
  version: () => invoke<AppVersion>("update_version"),
  look: () => invoke<NewVersion | null>("update_look"),
  get: (onProgress) => invoke("update_get", { onProgress: channel<UpdateProgress>(onProgress) }),
  install: () => invoke("update_install"),
};
