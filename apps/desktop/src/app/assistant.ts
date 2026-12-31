import {
  leaveFixes,
  markLooked,
  isWithAssistant,
  newCheck,
  propose,
  readCheck,
  takeFixes,
  type Check,
  type Project,
} from "@mindroads/engine";
import { newId, type Id } from "@mindroads/format";
import { patient } from "@mindroads/retrieval";
import type { Desk } from "@mindroads/mcp-tools/checking";
import { useSyncExternalStore } from "react";
import { assistantLink, documents, inDesktopApp, pageFetcher } from "../host.ts";
import { edit, projectNow, projectsNow, stopSorting } from "./maker.ts";
import { questionsNow } from "./papers.ts";
import { beginSorting, saveHomes, sortingsNow } from "./sortings.ts";

// This file must never import what the learner did, such as progress.ts or exams.ts. The assistant
// sees lessons, and the old exams when it is asked to sort them.

/**
 * The learner's own Claude Code or Codex reads lessons and proposes repairs, or makes a roadmap
 * that was given to it. It connects to the
 * app, never the other way: the app starts no assistant and sees no login (SPEC 7.6).
 */
export interface Heard {
  at: number;
  tool: string;
  detail: string;
}
interface Assistant {
  on: boolean;
  /** The program that the assistant starts. Null while the way in is closed. */
  program: string | null;
  problem: string | null;
  checks: Record<Id, Check>;
  /** What it did since the app opened, the newest first. */
  heard: Heard[];
}
const ON = "mindroads.assistant";
const KIND = "check";
const MOST_HEARD = 100;
let state: Assistant = {
  on: localStorage.getItem(ON) === "yes",
  program: null,
  problem: null,
  checks: {},
  heard: [],
};
const listeners = new Set<() => void>();
const change = (next: Partial<Assistant>) => {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
};
export const useAssistant = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );

let saving: Promise<unknown> = Promise.resolve();
const keep = async (check: Check) => {
  change({ checks: { ...state.checks, [check.roadmap]: check } });
  const saved = saving.then(() => documents.put(KIND, check.roadmap, JSON.stringify(check)));
  saving = saved.catch(() => undefined);
  await saved;
};
const heard = (tool: string, detail: string) =>
  change({
    heard: [{ at: Date.now(), tool, detail: detail.slice(0, 300) }, ...state.heard].slice(
      0,
      MOST_HEARD,
    ),
  });
const desk: Desk = {
  builds: () => projectsNow().filter(isWithAssistant),
  change: async (id, act) => {
    // The learner may have taken it back meanwhile.
    await edit(id, (p) => (isWithAssistant(p) ? act(p) : p));
  },
  fetcher: patient(pageFetcher),
  requests: () =>
    Object.values(state.checks).flatMap((check) => {
      const project = check.open ? projectNow(check.roadmap) : undefined;
      return project ? [{ check, project }] : [];
    }),
  propose: async (roadmap, given) => {
    const [check, project] = [state.checks[roadmap], projectNow(roadmap)];
    if (!check || !project) return "This roadmap is gone.";
    const result = propose(check, project, given, newId());
    if ("problem" in result) return result.problem;
    await keep(result.check);
    return null;
  },
  looked: async (roadmap, step, by, note) => {
    const [check, project] = [state.checks[roadmap], projectNow(roadmap)];
    if (check && project) await keep(markLooked(check, project, step, by, note));
  },
  sortings: () =>
    Object.values(sortingsNow()).flatMap((sorting) => {
      const wanted = sorting.open && sorting.with === "assistant";
      const project = wanted ? projectNow(sorting.roadmap) : undefined;
      return project ? [{ sorting, project, questions: questionsNow(project) }] : [];
    }),
  sort: async (roadmap, by, homes) => {
    const project = projectNow(roadmap);
    return project
      ? saveHomes(project, by, homes)
      : { problems: homes.map(() => "This roadmap is gone."), left: 0 };
  },
};
const answer = async (id: number, line: string) => {
  let text = "";
  try {
    // Only who uses an assistant needs these.
    const { answerTo, createLearnerServer } = await import("@mindroads/mcp-tools/checking");
    text = (await answerTo(() => createLearnerServer(desk, heard), line)) ?? "";
  } catch (error) {
    heard("problem", String(error));
  }
  await assistantLink.answer(id, text);
};

const open = async () => {
  try {
    const program = await assistantLink.listen(({ id, line }) => void answer(id, line));
    if (state.on) change({ program, problem: null });
    else await assistantLink.stop();
  } catch (error) {
    change({ problem: error instanceof Error ? error.message : String(error) });
  }
};
export const turnOn = async (on: boolean) => {
  localStorage.setItem(ON, on ? "yes" : "no");
  change({ on, program: null, problem: null });
  if (on) await open();
  else await assistantLink.stop().catch(() => undefined);
};
const load = async () => {
  const saved = (await documents.list(KIND)).flatMap((text) => readCheck(text) ?? []);
  change({ checks: Object.fromEntries(saved.map((c) => [c.roadmap, c])) });
  if (state.on) await open();
};
if (inDesktopApp) void load().catch(() => undefined);

export const askToCheck = async (project: Project, lessons: Id[], wanted?: Record<Id, string>) => {
  // A roadmap that came from elsewhere becomes one that can be changed.
  await edit(project.id, (p) => ({ ...p }));
  await keep(newCheck(project.id, lessons, state.checks[project.id], undefined, wanted));
  if (!state.on) await turnOn(true);
};
export const askToSort = async (project: Project) => {
  await stopSorting(project.id);
  await edit(project.id, (p) => ({ ...p }));
  await beginSorting(project.id, "assistant");
  if (!state.on) await turnOn(true);
};
export const stopCheck = async (roadmap: Id) => {
  const check = state.checks[roadmap];
  if (check) await keep({ ...check, open: false });
};
export const take = async (roadmap: Id, ids: Id[]) => {
  let next: Check | undefined;
  await edit(roadmap, (p) => {
    const result = takeFixes(state.checks[roadmap]!, p, ids);
    next = result.check;
    return result.project;
  });
  if (next) await keep(next);
};
export const leave = async (roadmap: Id, ids: Id[]) => {
  const check = state.checks[roadmap];
  if (check) await keep(leaveFixes(check, ids));
};
