import {
  sourcesUsedBy,
  type Content,
  type Id,
  type Roadmap,
  type Source,
  type Step,
} from "@mindroads/format";
import type { ExamPoints } from "./exam.ts";
import type { Material } from "./materials.ts";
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
  /** Good to know first, but not needed. Only roadmaps from a file have these. */
  helps?: Id[];
  topics: { id: Id; label: string; detail: string }[];
  /** What to look up for this step. */
  search: string;
  /** The points of a course plan that it teaches. */
  covers?: string[];
}
export interface PlannedStage {
  id: Id;
  title: string;
  goal: string;
  /** Null until this stage is planned. */
  steps: PlannedStep[] | null;
  /** The points of a course plan that belong here. */
  covers?: string[];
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
  /** What a second solution said about the worked example. Lessons from before have none. */
  example?: "right" | "mended" | "removed";
}
/** Steps that the learner misses in a plan that is being written already, or is finished. */
export interface Addition {
  wish: string;
  /** What the model proposes. It becomes part of the plan when the learner says yes. */
  stage?: PlannedStage;
  /** Why it did not work. */
  failed?: string;
}
/**
 * Another plan for a roadmap that is written already, for example after a curriculum. The one that
 * is there stays until the learner says yes.
 */
export interface Revision {
  wish: string;
  outcomes: string[];
  /** Null until they are planned. */
  stages: PlannedStage[] | null;
  failed?: string;
}
export interface Trouble {
  /** Refused: the topic is one we do not help with. Offline: no source could be read. */
  kind: "refused" | "offline" | "failed";
  message: string;
}

/** What somebody who knows the subject said about a mistake in a lesson. */
export interface KnownError {
  text: string;
  /** The plan of the lesson says it right now, so a new version does not begin with the mistake. */
  planned?: true;
  /** What the newest version still seems to have wrong. */
  doubt?: string;
}
export interface Project {
  version: 1;
  id: Id;
  created: string;
  model: string;
  /**
   * The learner's own assistant plans and writes this one, such as Claude Code. The model of this
   * computer then leaves it alone, until the learner hands it over.
   */
  assistant?: {
    /** What it calls itself. */
    name?: string;
    /** The model of this computer goes on in its place. */
    handed?: true;
  };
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
  /** What is known to be wrong in a lesson. It goes before the plan, the sources and the model. */
  corrections?: Record<Id, KnownError[]>;
  /** What the learner said about the course that was searched for such wishes already. */
  heard?: string[];
  /** New versions of steps that wait for the learner to choose. */
  drafts: Record<Id, Written>;
  /** Versions from before, oldest first. */
  earlier: Record<Id, Step[]>;
  earlierPlan: PlannedStage[] | null;
  /** What the learner could do after the earlier plan, when that was something else. */
  earlierOutcomes?: string[];
  addition: Addition | null;
  revision: Revision | null;
  /** Pages and texts that the learner gave. Only an assistant that they chose sees them too. */
  materials: Material[];
  /** What the old exams among them ask for. */
  exam?: ExamPoints;
  /** Lessons from before whose worked example is still to be checked. */
  recheck?: Id[];
  /** Steps that failed, with the reason. They are skipped until somebody tries again. */
  failed: Record<Id, string>;
  trouble: Trouble | null;
  /** Which prompts made it. */
  prompts: string[];
  /**
   * It was not made here: it came with the app or from a file, and the learner changes it. The
   * original is still there, and comes back when this project is deleted.
   */
  opened?: Pick<Roadmap, "tags" | "basedOn"> & {
    /** Sources that no lesson cites, such as the exams it was made from. */
    credits?: Id[];
  };
}

export const newProject = (
  id: Id,
  request: Request,
  model: string,
  created = new Date().toISOString(),
  materials: Material[] = [],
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
  revision: null,
  materials,
  failed: {},
  trouble: null,
  prompts: [],
});

const SUBJECT_OF: Readonly<Record<string, Subject>> = {
  programming: "programming",
  language: "language",
  maths_science: "maths_science",
  science: "maths_science",
  technology: "maths_science",
  music: "music",
  craft: "craft",
  crafts: "craft",
};
/**
 * A roadmap that was made elsewhere, so that it can be changed like one that was made here. It
 * keeps its ids, and with them the progress of the learner. The subject is only a first guess:
 * the model is asked before the first step is written again.
 */
export const projectOf = ({ roadmap, steps, sources }: Content): Project => {
  const cited = new Set(Object.values(steps).flatMap((s) => [...sourcesUsedBy(s)]));
  return {
    ...newProject(
      roadmap.id,
      { topic: roadmap.title, level: roadmap.level, depth: "solid", language: roadmap.language },
      roadmap.madeWith.model,
      roadmap.madeWith.date,
    ),
    scope: {
      title: roadmap.title,
      summary: roadmap.summary,
      subject: SUBJECT_OF[roadmap.category] ?? "knowledge",
      field: "",
      care: Object.values(steps).some((s) => s.blocks.some((b) => b.type === "warning")),
      outcomes: roadmap.outcomes,
      assumedKnowledge: roadmap.assumedKnowledge,
      queries: [],
    },
    // Their text was never read here. A page that is needed again is fetched again.
    pages: Object.fromEntries(
      Object.entries(sources).map(([id, source]) => [id, { source, text: "" }]),
    ),
    stages: roadmap.stages.map((stage) => ({
      id: stage.id,
      title: stage.title,
      goal: stage.title,
      steps: stage.stepIds.map((id): PlannedStep => {
        const { title, goal, minutes, topics = [] } = steps[id]!;
        const before = (kind: "requires" | "helps") =>
          roadmap.links.filter((l) => l.to === id && l.kind === kind).map((l) => l.from);
        const helps = before("helps");
        return {
          id,
          title,
          goal,
          minutes,
          needs: before("requires"),
          ...(helps.length ? { helps } : {}),
          topics,
          search: title,
        };
      }),
    })),
    approved: true,
    written: Object.fromEntries(
      Object.entries(steps).map(([id, step]) => [
        id,
        { step: mendStep(step), drawing: null, judged: true },
      ]),
    ),
    opened: {
      tags: roadmap.tags,
      credits: Object.keys(sources).filter((id) => !cited.has(id)),
      ...(roadmap.basedOn ? { basedOn: roadmap.basedOn } : {}),
    },
  };
};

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

/** The name of the whole roadmap, as the learner wants it. */
export const renameRoadmap = (p: Project, title: string): Project => {
  const clean = title.trim().slice(0, 160).trim();
  return clean && p.scope ? { ...p, scope: { ...p.scope, title: clean } } : p;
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
