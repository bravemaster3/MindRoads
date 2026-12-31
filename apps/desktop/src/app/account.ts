import { hashOf, writeRoadmapFile, type Content } from "@mindroads/format";
import type { HubPerson } from "@mindroads/host";
import { HUB_ADDRESS } from "@mindroads/i18n";
import { useEffect, useSyncExternalStore } from "react";
import { hubLink, inDesktopApp } from "../host.ts";
import type { Entry } from "./library.ts";

// This file must never import learner data, such as progress.ts (hard rule 3).

/** The account on the hub. The app works without one, and never waits for it. */
interface Account {
  hub: string;
  /** Null: nobody is signed in. Undefined: not known yet, or the hub cannot be reached. */
  person: HubPerson | null | undefined;
  /** The code to compare, while the person says yes in the browser. */
  code: string | null;
  /** Whether the roadmaps are kept online too. Null until the person chose. */
  online: boolean | null;
  keeping: boolean;
  /** "late": nobody said yes in time. Otherwise in the words of the computer. */
  problem: string | null;
  /** Goes up when it is time to try again what did not go online. */
  round: number;
}
const ADDRESS = "mindroads.hub.address";
const ONLINE = "mindroads.hub.online";
const SENT = "mindroads.hub.sent";
const usual = (import.meta.env["VITE_HUB_URL"] as string | undefined) ?? HUB_ADDRESS;
const onlineNow = () => {
  const kept = localStorage.getItem(ONLINE);
  return kept === null ? null : kept === "yes";
};
let state: Account = {
  hub: localStorage.getItem(ADDRESS) ?? usual,
  person: undefined,
  code: null,
  online: onlineNow(),
  keeping: false,
  problem: null,
  round: 0,
};
const listeners = new Set<() => void>();
const change = (next: Partial<Account>) => {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
};
export const useAccount = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );

export const hubNow = () => state.hub;
export const noteProblem = (error: unknown) => {
  change({ problem: reason(error) });
  tryLater(reason(error));
};
export const noteWell = () => {
  waited = 0;
  if (state.problem !== null && state.problem !== "late") change({ problem: null });
};

const FIRST_WAIT = 2 * 60_000;
const LONGEST_WAIT = 60 * 60_000;
let waited = 0;
let next: ReturnType<typeof setTimeout> | undefined;
/** The site can be away or older than the app for a while. Each time the wait gets longer. */
const tryLater = (problem: string) => {
  // The site read it and said no. Sending the same again would change nothing.
  if (/status (400|401|409|413)|signed out/.test(problem) || next) return;
  waited = Math.min(waited ? waited * 2 : FIRST_WAIT, LONGEST_WAIT);
  next = setTimeout(() => {
    next = undefined;
    void lookWho().then(() => change({ round: state.round + 1 }));
  }, waited);
};

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

export const lookWho = async () => {
  if (!inDesktopApp) return;
  const { hub } = state;
  try {
    const person = await hubLink.me(hub);
    if (state.hub === hub) change({ person, problem: null });
  } catch (error) {
    if (state.hub === hub) noteProblem(error);
  }
};

const EVERY = 2000;
const LONGEST = 10 * 60_000;
let round = 0;
export const signIn = async () => {
  const mine = (round += 1);
  const { hub } = state;
  change({ problem: null });
  try {
    change({ code: await hubLink.connect(hub) });
    const until = Date.now() + LONGEST;
    while (mine === round && Date.now() < until) {
      await new Promise((go) => setTimeout(go, EVERY));
      if (mine !== round) return;
      if (!(await hubLink.connected(hub))) continue;
      change({ code: null });
      return await lookWho();
    }
    if (mine === round) change({ code: null, problem: "late" });
  } catch (error) {
    if (mine === round) change({ code: null, problem: reason(error) });
  }
};
export const stopSignIn = () => {
  round += 1;
  change({ code: null });
};
const forgetSent = () => {
  localStorage.removeItem(SENT);
  localStorage.removeItem("mindroads.hub.exams");
};
const forget = () => {
  localStorage.removeItem(ONLINE);
  forgetSent();
  change({ online: null });
};
export const signOut = async () => {
  try {
    await hubLink.leave(state.hub);
    // The next person decides again.
    forget();
    change({ person: null, problem: null });
  } catch (error) {
    change({ problem: reason(error) });
  }
};
export const chooseOnline = (online: boolean) => {
  localStorage.setItem(ONLINE, online ? "yes" : "no");
  if (!online) forgetSent();
  change({ online, problem: null });
};

export const addressOf = (typed: string): string | null => {
  const text = typed.trim();
  try {
    const url = new URL(/^https?:\/\//.test(text) ? text : `https://${text}`);
    // Some browsers accept a host with spaces in it.
    return /^(localhost|[a-z\d-]+(\.[a-z\d-]+)+)$/.test(url.hostname) ? url.origin : null;
  } catch {
    return null;
  }
};
/** Another hub knows nothing of this person, so everything begins again. */
export const chooseHub = (typed: string): boolean => {
  const hub = addressOf(typed || usual);
  if (!hub) return false;
  if (hub === state.hub) return true;
  localStorage.setItem(ADDRESS, hub);
  stopSignIn();
  forget();
  change({ hub, person: undefined, problem: null });
  void lookWho();
  return true;
};

const sent = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(SENT) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
};
/** What is online already, by roadmap. */
export const sentNow = sent;
/** Puts a private copy online, and gives back the path of its page. */
export const keepOnline = async (content: Content): Promise<string> => {
  const hash = await hashOf(content.roadmap);
  const path = await hubLink.keep(state.hub, await writeRoadmapFile(content));
  if (state.online)
    localStorage.setItem(SENT, JSON.stringify({ ...sent(), [content.roadmap.id]: hash }));
  return path;
};

const QUIET = 5000;
let busy = false;
/** Sends what changed. The examples of the app stay out, because everybody has them. */
const keepAll = async (entries: readonly Entry[], stopped: () => boolean) => {
  if (busy) return;
  busy = true;
  let problem: string | null = null;
  try {
    for (const { content, own } of entries) {
      if (stopped()) return;
      if (!own || sent()[content.roadmap.id] === (await hashOf(content.roadmap))) continue;
      change({ keeping: true });
      try {
        await keepOnline(content);
      } catch (error) {
        // One that does not work keeps no other one back.
        problem = reason(error);
        // The key is gone when the computer was disconnected on the hub.
        if (/401|signed out/.test(problem)) return await lookWho();
      }
    }
  } finally {
    busy = false;
    if (state.keeping) change({ keeping: false, problem });
    if (problem) tryLater(problem);
  }
};
/** While a roadmap is being written it changes all the time, so it goes online when that rests. */
export const useKeptOnline = (entries: readonly Entry[] | null, working: string | null) => {
  const { person, online, round: again } = useAccount();
  const on = Boolean(person) && online === true;
  useEffect(() => {
    void lookWho();
  }, []);
  useEffect(() => {
    if (!on || !entries) return;
    let gone = false;
    const wait = setTimeout(
      () =>
        void keepAll(
          entries.filter((e) => e.content.roadmap.id !== working),
          () => gone,
        ),
      QUIET,
    );
    return () => {
      gone = true;
      clearTimeout(wait);
    };
  }, [on, entries, working, again]);
};
