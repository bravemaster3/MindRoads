/**
 * Makes a roadmap with a local model, without the app. For judging prompts and models.
 *
 *   pnpm eval:generate "Sensors and electronics" --model qwen --depth quick --steps 2
 *
 * The project is saved in .cache/generate after every job, so the same command goes on where it
 * stopped. --steps limits how many steps are written.
 */
import { generateJson } from "@mindroads/providers";
import { newId } from "@mindroads/format";
import { nodePageFetcher } from "@mindroads/host/node";
import {
  contentOf,
  newProject,
  nextJob,
  plannedSteps,
  runJob,
  type Project,
  type Request,
} from "@mindroads/engine";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { startLocalModel } from "./local-model.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    model: { type: "string", default: "qwen" },
    depth: { type: "string", default: "quick" },
    level: { type: "string", default: "starter" },
    lang: { type: "string", default: "en" },
    steps: { type: "string", default: "2" },
  },
});
const topic = positionals[0] ?? "Sensors and electronics";
const folder = ".cache/generate";
mkdirSync(folder, { recursive: true });
const slug = `${topic}-${values.model}-${values.depth}-${values.lang}`.replace(
  /[^\p{L}\p{N}]+/gu,
  "-",
);
const file = `${folder}/${slug}.json`;

const model = await startLocalModel(values.model);
let project: Project = existsSync(file)
  ? (JSON.parse(readFileSync(file, "utf8")) as Project)
  : newProject(
      newId(),
      {
        topic,
        level: values.level as Request["level"],
        depth: values.depth as Request["depth"],
        language: values.lang,
      },
      model.name,
    );
let asked = 0;
const services = {
  fetcher: nodePageFetcher(),
  ask: async (request: Parameters<Parameters<typeof runJob>[2]["ask"]>[0]) => {
    asked += 1;
    return (await generateJson(model, request)).value;
  },
};
try {
  for (;;) {
    if (!project.approved && project.stages?.every((s) => s.steps))
      project = { ...project, approved: true };
    const job = nextJob(project);
    const ready = Object.values(project.written).filter((w) => w.judged && !w.drawing).length;
    if (!job || (job.kind === "write" && ready >= Number(values.steps))) break;
    const started = performance.now();
    asked = 0;
    project = await runJob(project, job, services);
    writeFileSync(file, JSON.stringify(project, null, 1));
    const seconds = ((performance.now() - started) / 1000).toFixed(1);
    console.log(`${seconds.padStart(6)} s  ${asked} calls  ${JSON.stringify(job).slice(0, 110)}`);
  }
} finally {
  model.stop();
}
const claims = Object.values(project.written).flatMap((w) => w.step.claims);
const count = (status: string) => claims.filter((c) => c.status === status).length;
console.log({
  file,
  trouble: project.trouble,
  steps: plannedSteps(project).length,
  written: Object.keys(project.written).length,
  failed: project.failed,
  facts: claims.length,
  supported: count("supported"),
  partly: count("partly_supported"),
  unsourced: count("unsourced"),
  disputed: count("disputed"),
  valid: (await contentOf(project, "eval")) !== null,
});
