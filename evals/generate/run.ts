/**
 * Makes a roadmap with a local model, without the app. For judging prompts and models.
 *
 *   pnpm eval:generate "Sensors and electronics" --model gemma-4-e4b --depth quick --steps 2
 *   pnpm eval:generate --golden --model gemma-4-e4b
 *   pnpm eval:generate --golden --only "Rust|vélo" --model gemma-4-12b
 *
 * The same command goes on where it stopped. --golden takes every topic of golden.json, writes one
 * step of each and prints the measures of SPEC 14. That takes hours on a processor, and about 40 minutes on a graphics card.
 */
import type { Request } from "@mindroads/engine";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { startLocalModel } from "./local-model.ts";
import { make, summary } from "./make.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    model: { type: "string", default: "gemma" },
    depth: { type: "string", default: "quick" },
    level: { type: "string", default: "starter" },
    lang: { type: "string", default: "en" },
    steps: { type: "string", default: "1" },
    only: { type: "string", default: "" },
    golden: { type: "boolean", default: false },
  },
});
const golden = JSON.parse(readFileSync("evals/generate/golden.json", "utf8")) as {
  topic: string;
  language: string;
  level: Request["level"];
}[];
const requests: Request[] = values.golden
  ? golden
      .filter((g) => new RegExp(values.only).test(g.topic))
      .map((g) => ({ ...g, depth: "quick" }))
  : [
      {
        topic: positionals[0] ?? "Sensors and electronics",
        level: values.level as Request["level"],
        depth: values.depth as Request["depth"],
        language: values.lang,
      },
    ];

const model = await startLocalModel(values.model);
const all: (ReturnType<typeof summary> & { valid: boolean })[] = [];
try {
  for (const request of requests) {
    console.log(`\n${request.topic} (${request.language})`);
    const made = await make(model, request, Number(values.steps));
    all.push({ ...summary(made), valid: made.valid });
    console.log({ file: made.file, ...all.at(-1) });
  }
} finally {
  model.stop();
}
const sum = (key: "written" | "failed" | "facts" | "supported" | "drawings" | "drawn") =>
  all.reduce((n, s) => n + s[key], 0);
const share = (part: number, whole: number) =>
  whole ? `${Math.round((100 * part) / whole)}% (${part} of ${whole})` : "none";
if (values.golden)
  console.table({
    model: model.name,
    "plans made": share(all.filter((s) => s.planned > 0).length, all.length),
    "valid steps, gate 98%": share(sum("written"), sum("written") + sum("failed")),
    "drawings made, gate 95%": share(sum("drawn"), sum("drawings")),
    "facts supported, gate 80%": share(sum("supported"), sum("facts")),
    "slowest first step, gate 5 min": `${Math.round(Math.max(...all.map((s) => s.firstStep ?? 0)) / 60)} min`,
  });
