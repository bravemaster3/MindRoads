import type { Id } from "@mindroads/format";
import type { HubWish } from "@mindroads/host";
import { useEffect, useSyncExternalStore } from "react";
import { hubLink, inDesktopApp } from "../host.ts";
import { hubNow, useAccount } from "./account.ts";

/** What readers on the hub would change in the lessons of this person. */
interface Wishes {
  list: HubWish[];
  /** By lesson: the comments that a model is working on, and the words that it got. */
  started: Record<Id, { ids: Id[]; text: string }>;
  problem: string | null;
}
const STARTED = "mindroads.wishes";
const EVERY = 10 * 60_000;
const startedNow = (): Wishes["started"] => {
  try {
    return JSON.parse(localStorage.getItem(STARTED) ?? "{}") as Wishes["started"];
  } catch {
    return {};
  }
};
let state: Wishes = { list: [], started: startedNow(), problem: null };
const listeners = new Set<() => void>();
const change = (next: Partial<Wishes>) => {
  state = { ...state, ...next };
  if (next.started) localStorage.setItem(STARTED, JSON.stringify(next.started));
  for (const listener of listeners) listener();
};
export const useWishes = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

export const lookForWishes = async () => {
  try {
    change({ list: await hubLink.wishes(hubNow()), problem: null });
  } catch (error) {
    change({ problem: reason(error) });
  }
};
/** Once when somebody is signed in, and now and then after that. */
export const useWishRounds = () => {
  const { person, hub } = useAccount();
  const who = person ? `${person.email} ${hub}` : null;
  useEffect(() => {
    if (!inDesktopApp) return;
    if (!who) return change({ list: [] });
    void lookForWishes();
    const timer = setInterval(() => void lookForWishes(), EVERY);
    return () => clearInterval(timer);
  }, [who]);
};

export const startWish = (step: Id, ids: Id[], text: string) =>
  change({ started: { ...state.started, [step]: { ids, text } } });
export const againWish = (step: Id) => {
  const { [step]: _, ...started } = state.started;
  change({ started });
};
/** The readers hear it. What could not be sent stays in the list. */
export const closeWishes = async (step: Id, ids: readonly Id[], how: "done" | "declined") => {
  try {
    for (const id of ids) {
      await hubLink.closeWish(hubNow(), id, how);
      change({ list: state.list.filter((w) => w.id !== id), problem: null });
    }
    if (!state.list.some((w) => w.step === step)) againWish(step);
  } catch (error) {
    change({ problem: reason(error) });
  }
};
