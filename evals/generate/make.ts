import {
  contentOf,
  isReady,
  newProject,
  nextJob,
  plannedSteps,
  runJob,
  type Project,
  type Request,
} from "@mindroads/engine";
import { newId } from "@mindroads/format";
import type { FetchedPage, PageFetcher } from "@mindroads/host";
import { nodePageFetcher } from "@mindroads/host/node";
import { generateJson } from "@mindroads/providers";
import { patient } from "@mindroads/retrieval";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { startLocalModel } from "./local-model.ts";

const folder = ".cache/generate";
const pages = ".cache/pages";

/** Every model reads the same pages, and nobody is asked twice for one. */
const kept = (fetcher: PageFetcher): PageFetcher => ({
  async fetchPage(url) {
    const file = `${pages}/${createHash("sha256").update(url).digest("hex")}.json`;
    if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8")) as FetchedPage;
    const page = await fetcher.fetchPage(url);
    mkdirSync(pages, { recursive: true });
    writeFileSync(file, JSON.stringify(page));
    return page;
  },
});

export interface Made {
  project: Project;
  /** What the project itself does not remember. */
  measured: { seconds: number; firstStep: number | null; drawings: number; drawn: number };
}

/** Works on one roadmap until `steps` steps are ready. Saved after every job, so it can go on. */
export const make = async (
  model: Awaited<ReturnType<typeof startLocalModel>>,
  request: Request,
  steps: number,
): Promise<Made & { file: string; valid: boolean }> => {
  mkdirSync(folder, { recursive: true });
  const name = [request.topic, request.language, request.depth, model.name.split("-q4")[0]];
  const file = `${folder}/${name.join("-").replace(/[^\p{L}\p{N}]+/gu, "-")}.json`;
  const made: Made = existsSync(file)
    ? (JSON.parse(readFileSync(file, "utf8")) as Made)
    : {
        project: newProject(newId(), request, model.name),
        measured: { seconds: 0, firstStep: null, drawings: 0, drawn: 0 },
      };
  const services: Parameters<typeof runJob>[2] = {
    fetcher: kept(patient(nodePageFetcher())),
    ask: async (question) => {
      const { value } = await generateJson(model, question);
      // The project keeps only what was good enough. For judging prompts the rest matters too.
      appendFileSync(file.replace(/json$/, "answers.jsonl"), `${JSON.stringify(value)}\n`);
      return value;
    },
  };
  const { measured } = made;
  for (;;) {
    if (!made.project.approved && made.project.stages?.every((s) => s.steps))
      made.project = { ...made.project, approved: true };
    const job = nextJob(made.project);
    const ready = plannedSteps(made.project).filter((s) => isReady(made.project, s.id)).length;
    if (ready > 0) measured.firstStep ??= measured.seconds;
    const tried = ready + Object.keys(made.project.failed).length;
    if (!job || (job.kind === "write" && tried >= steps)) break;
    const started = performance.now();
    made.project = await runJob(made.project, job, services);
    const seconds = (performance.now() - started) / 1000;
    measured.seconds += seconds;
    if (job.kind === "draw") {
      measured.drawings += 1;
      const { step } = made.project.written[job.step]!;
      if (step.blocks.some((b) => b.type === "visual")) measured.drawn += 1;
    }
    writeFileSync(file, JSON.stringify(made, null, 1));
    console.log(`${seconds.toFixed(1).padStart(6)} s  ${JSON.stringify(job).slice(0, 110)}`);
  }
  return { ...made, file, valid: (await contentOf(made.project, "eval")) !== null };
};

export const summary = ({ project, measured }: Made) => {
  const claims = Object.values(project.written).flatMap((w) => w.step.claims);
  const count = (status: string) => claims.filter((c) => c.status === status).length;
  return {
    title: project.scope?.title,
    subject: project.scope?.subject,
    trouble: project.trouble?.kind ?? null,
    planned: plannedSteps(project).length,
    written: Object.keys(project.written).length,
    failed: Object.keys(project.failed).length,
    facts: claims.length,
    supported: count("supported"),
    partly: count("partly_supported"),
    unsourced: count("unsourced"),
    disputed: count("disputed"),
    ...measured,
  };
};
