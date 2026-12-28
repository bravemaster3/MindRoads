import type { Id, Roadmap, Source, Step } from "@mindroads/format";
import type { PictureKind } from "./pictures.ts";
import { mendStep } from "./python.ts";

/**
 * Everything the engine knows about one roadmap that is being made. It is saved whole after every
 * job, and the next job follows from what is still missing (see run.ts). So closing the app
 * loses at most the job that was running.
 */
export type Depth = "quick" | "solid" | "deep";
/** How a subject wants to be taught. It decides what a step must contain. */
export type Subject =
  "programming" | "language" | "maths_science" | "music" | "craft" | "knowledge";

export interface Request {
  topic: string;
  level: Roadmap["level"];
  depth: Depth;
  /** BCP 47. */
  language: string;
  /** What the learner wants to do with it, in their own words. */
  purpose?: string;
  /** What the learner asked to change in the plan, oldest first. */
  wishes?: string[];
}

export interface Scope {
  title: string;
  summary: string;
  subject: Subject;
  /** One or two words that tell this field from others, for searching. */
  field: string;
  care: boolean;
  outcomes: string[];
  assumedKnowledge: string[];
  queries: string[];
}
export interface CollectedPage {
  source: Source;
  text: string;
}
export interface PlannedStep {
  id: Id;
  title: string;
  goal: string;
  minutes: number;
  needs: Id[];
  topics: { id: Id; label: string; detail: string }[];
  /** What to look up for this step. */
  search: string;
}
export interface PlannedStage {
  id: Id;
  title: string;
  goal: string;
  /** Null until this stage is planned. */
  steps: PlannedStep[] | null;
}
export interface Drawing {
  type: PictureKind;
  shows: string;
  /** The block it stands behind. */
  after?: Id;
}
export interface Written {
  step: Step;
  /** The drawing the writer asked for, until it is made or given up. */
  drawing: Drawing | null;
  /** The ones that come after it. Projects from before had one at most. */
  later?: Drawing[];
  judged: boolean;
}
/** Steps that the learner misses in a plan that is being written already, or is finished. */
export interface Addition {
  wish: string;
  /** What the model proposes. It becomes part of the plan when the learner says yes. */
  stage?: PlannedStage;
  /** Why it did not work. */
  failed?: string;
}
export interface Trouble {
  /** Refused: the topic is one we do not help with. Offline: no source could be read. */
  kind: "refused" | "offline" | "failed";
  message: string;
}

export interface Project {
  version: 1;
  id: Id;
  created: string;
  model: string;
  request: Request;
  scope: Scope | null;
  /** Searches that are done, by their words. */
  searched: string[];
  pages: Record<Id, CollectedPage>;
  /** The learner chose to go on although nothing could be looked up. */
  withoutSources: boolean;
  stages: PlannedStage[] | null;
  /** The learner has seen the plan and said yes. */
  approved: boolean;
  /** The learner stopped it. It then waits for them, also after the app was closed. */
  paused: boolean;
  /** Written before all others. */
  first: Id | null;
  written: Record<Id, Written>;
  /**
   * What the learner wants changed in a step. "failed" says why it did not work. With "auto" the
   * new version takes the place of the old one by itself, and the old one stays an earlier version.
   */
  wishes: Record<Id, { text: string; failed?: string; auto?: boolean }>;
  /** What the learner wants in every step, oldest first. Steps that are written later follow it too. */
  rules: string[];
  /** New versions of steps that wait for the learner to choose. */
  drafts: Record<Id, Written>;
  /** Versions from before, oldest first. */
  earlier: Record<Id, Step[]>;
  earlierPlan: PlannedStage[] | null;
  addition: Addition | null;
  /** Steps that failed, with the reason. They are skipped until somebody tries again. */
  failed: Record<Id, string>;
  trouble: Trouble | null;
  /** Which prompts made it. */
  prompts: string[];
}

export const newProject = (
  id: Id,
  request: Request,
  model: string,
  created = new Date().toISOString(),
): Project => ({
  version: 1,
  id,
  created,
  model,
  request,
  scope: null,
  searched: [],
  pages: {},
  withoutSources: false,
  stages: null,
  approved: false,
  paused: false,
  first: null,
  written: {},
  wishes: {},
  rules: [],
  drafts: {},
  earlier: {},
  earlierPlan: null,
  addition: null,
  failed: {},
  trouble: null,
  prompts: [],
});

/** Reads what was saved, also by a version of the app that knew less. */
export const readProject = (text: string): Project | null => {
  try {
    const saved = JSON.parse(text) as Project;
    if (saved.version !== 1) return null;
    const base = newProject(saved.id, saved.request, saved.model, saved.created);
    // From before pausing was written down. Nobody knows, so the learner decides.
    const project: Project = Object.assign(base, { paused: true }, saved);
    const mended = (all: Record<Id, Written>) =>
      Object.fromEntries(
        Object.entries(all).map(([id, w]) => [id, { ...w, step: mendStep(w.step) }]),
      );
    return {
      ...project,
      written: mended(project.written),
      drafts: mended(project.drafts),
      earlier: Object.fromEntries(
        Object.entries(project.earlier).map(([id, steps]) => [id, steps.map(mendStep)]),
      ),
    };
  } catch {
    return null;
  }
};

/** The field and the topic, in words. */
export const aboutOf = (p: Project) => `${p.scope?.field ?? ""} ${p.request.topic}`;

export const plannedSteps = (p: Project): PlannedStep[] =>
  (p.stages ?? []).flatMap((s) => s.steps ?? []);

/** Takes a step out of the plan. Steps that needed it now need what it needed. */
export const withoutStep = (p: Project, id: Id): Project => {
  const gone = plannedSteps(p).find((s) => s.id === id);
  if (!gone || plannedSteps(p).length <= 1) return p;
  const stages = (p.stages ?? [])
    .map((stage) => ({
      ...stage,
      steps:
        stage.steps
          ?.filter((s) => s.id !== id)
          .map((s) =>
            s.needs.includes(id)
              ? { ...s, needs: [...new Set(s.needs.flatMap((n) => (n === id ? gone.needs : [n])))] }
              : s,
          ) ?? null,
    }))
    .filter((stage) => stage.steps?.length !== 0);
  return { ...p, stages };
};

export const renameStep = (p: Project, id: Id, title: string): Project => {
  const clean = title.trim().slice(0, 120);
  if (!clean) return p;
  const stages = (p.stages ?? []).map((stage) => ({
    ...stage,
    steps: stage.steps?.map((s) => (s.id === id ? { ...s, title: clean } : s)) ?? null,
  }));
  return { ...p, stages };
};

/** A step can be read when its facts are judged and its drawing is made or given up. */
export const isReady = (p: Project, id: Id): boolean => {
  const written = p.written[id];
  return written !== undefined && written.judged && written.drawing === null;
};
