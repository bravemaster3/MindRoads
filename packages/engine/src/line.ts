import type { Id } from "@mindroads/format";
import { examKey } from "./exam.ts";
import { draftReady, dropWish, isRevisionReady } from "./improve.ts";
import { plannedSteps, type Project } from "./project.ts";
import { nextInLine, nextJob, type Job } from "./run.ts";

/** One thing that a learner asked for, as they would say it. It can take several jobs. */
export interface Task {
  roadmap: Id;
  kind: "read" | "plan" | "replan" | "extend" | "write" | "improve" | "example";
  step?: Id;
  /** Part of a wish for all steps. */
  auto?: boolean;
}

const taskOf = (p: Project, job: Job): Task => {
  if (job.kind === "digest" || job.kind === "gather") return { roadmap: p.id, kind: "read" };
  if (job.kind === "replan") return { roadmap: p.id, kind: "replan" };
  if (job.kind === "extend") return { roadmap: p.id, kind: "extend" };
  if (!("step" in job)) return { roadmap: p.id, kind: "plan" };
  const { step } = job;
  if (job.kind === "example") return { roadmap: p.id, kind: "example", step };
  // A new version of a lesson is checked and drawn like a new lesson.
  if (job.kind !== "improve" && !p.drafts[step]) return { roadmap: p.id, kind: "write", step };
  return { roadmap: p.id, kind: "improve", step, ...(p.wishes[step]?.auto ? { auto: true } : {}) };
};
const withRead = (p: Project): Project => ({ ...p, exam: { of: examKey(p), points: [] } });
/** The project as it will be, as far as the line behind it is concerned. */
const after = (p: Project, task: Task): Project => {
  if (task.kind === "read")
    return withRead({
      ...p,
      materials: p.materials.map((m) => ({ ...m, kind: m.kind ?? "reading" })),
    });
  // The new plan waits for the learner, and what depends on it with it.
  if (task.kind === "replan")
    return { ...p, revision: { ...p.revision!, outcomes: [], stages: [] } };
  if (task.kind === "extend") return { ...p, addition: null };
  // A plan then waits for the learner.
  if (!task.step) return { ...p, paused: true };
  if (task.kind === "improve") return dropWish(p, task.step);
  if (task.kind === "example")
    return { ...p, recheck: (p.recheck ?? []).filter((x) => x !== task.step) };
  const step = p.written[task.step]?.step ?? {
    id: task.step,
    title: "",
    goal: "",
    minutes: 1,
    blocks: [],
    claims: [],
  };
  return {
    ...p,
    written: { ...p.written, [task.step]: { step, drawing: null, judged: true } },
  };
};

const MOST = 500;
/**
 * Everything that will be done without asking again, in the order in which it will happen. It
 * plays the real rule for the next job forward, so what a learner sees is what comes.
 */
export const upcoming = (
  projects: readonly Project[],
  now: { running: Id | null; ahead: Id | null; job: Job | null },
): Task[] => {
  const tasks: Task[] = [];
  let all = projects;
  let { running } = now;
  const take = (p: Project, job: Job) => {
    const task = taskOf(p, job);
    tasks.push(task);
    all = all.map((x) => (x.id === p.id ? after(x, task) : x));
    running = p.id;
  };
  const busy = now.job && projects.find((p) => p.id === now.running);
  // It began before the others came, and is finished first.
  if (busy && now.job) take(busy, now.job);
  while (tasks.length < MOST) {
    const p = nextInLine(all, { running, ahead: now.ahead });
    const job = p && nextJob(p);
    if (!p || !job) break;
    take(p, job);
  }
  return tasks;
};

/** What stands still until the learner says something. */
export interface Question {
  roadmap: Id;
  kind: "plan" | "replan" | "steps" | "version" | "trouble" | "failed" | "paused";
  step?: Id;
}
export const questionsOf = (p: Project): Question[] => {
  const roadmap = p.id;
  const list: Question[] = [];
  if (p.trouble) list.push({ roadmap, kind: "trouble" });
  else if (p.stages?.every((s) => s.steps) && !p.approved) list.push({ roadmap, kind: "plan" });
  if (isRevisionReady(p)) list.push({ roadmap, kind: "replan" });
  if (p.addition?.stage) list.push({ roadmap, kind: "steps" });
  for (const { id } of plannedSteps(p)) {
    if (p.wishes[id]?.auto) continue;
    if (draftReady(p, id)) list.push({ roadmap, kind: "version", step: id });
  }
  if (Object.keys(p.failed).length) list.push({ roadmap, kind: "failed" });
  if (p.paused && nextJob(p)) list.push({ roadmap, kind: "paused" });
  return list;
};
