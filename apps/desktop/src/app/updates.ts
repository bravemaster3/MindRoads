import type { NewVersion, UpdateProgress } from "@mindroads/host";
import { useEffect, useSyncExternalStore } from "react";
import { inDesktopApp, updater } from "../host.ts";

/** New versions of the app. They come by themselves, and wait for a yes before they are used. */
interface Updates {
  version: string | null;
  /** False for a copy that runs from the source. It is renewed with git. */
  installed: boolean;
  /** Whether the app looks by itself. */
  auto: boolean;
  stage: "idle" | "looking" | "latest" | "getting" | "ready" | "installing";
  found: NewVersion | null;
  progress: UpdateProgress | null;
  problem: string | null;
}
const AUTO = "mindroads.updates";
let state: Updates = {
  version: null,
  installed: false,
  auto: localStorage.getItem(AUTO) !== "no",
  stage: "idle",
  found: null,
  progress: null,
  problem: null,
};
const listeners = new Set<() => void>();
const change = (next: Partial<Updates>) => {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
};
export const useUpdates = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

export const chooseAuto = (auto: boolean) => {
  localStorage.setItem(AUTO, auto ? "yes" : "no");
  change({ auto });
  if (auto) void lookForUpdate();
};

export const lookForUpdate = async () => {
  if (!state.installed || !["idle", "latest"].includes(state.stage)) return;
  change({ stage: "looking", problem: null });
  try {
    const found = await updater.look();
    if (!found) return change({ stage: "latest", found });
    change({ stage: "getting", found, progress: null });
    await updater.get((progress) => change({ progress }));
    change({ stage: "ready" });
  } catch (error) {
    change({ stage: "idle", problem: reason(error) });
  }
};

export const installUpdate = async () => {
  change({ stage: "installing", problem: null });
  try {
    await updater.install();
  } catch (error) {
    change({ stage: "ready", problem: reason(error) });
  }
};

const EVERY = 6 * 60 * 60_000;
export const useUpdateRounds = () => {
  useEffect(() => {
    if (!inDesktopApp) return;
    const round = () => {
      if (state.auto) void lookForUpdate();
    };
    void updater
      .version()
      .then((here) => {
        change(here);
        round();
      })
      .catch(() => undefined);
    const timer = setInterval(round, EVERY);
    return () => clearInterval(timer);
  }, []);
};
