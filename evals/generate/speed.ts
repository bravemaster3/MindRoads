/**
 * How fast one model is here, and how much memory it takes. For the numbers in models.json.
 *
 *   pnpm exec tsx evals/generate/speed.ts gemma-4-12b            on the graphics card
 *   pnpm exec tsx evals/generate/speed.ts gemma-4-12b processor  without it
 */
import { generateJson } from "@mindroads/providers";
import { execFileSync } from "node:child_process";
import { startLocalModel } from "./local-model.ts";

const [part = "gemma-4-e4b", where] = process.argv.slice(2);
const cards = () => {
  try {
    const args = ["--query-gpu=memory.used", "--format=csv,noheader,nounits"];
    return Number(execFileSync("nvidia-smi", args, { encoding: "utf8" })) / 1024;
  } catch {
    return 0;
  }
};
const before = cards();
const started = performance.now();
const model = await startLocalModel(part, where === "processor");
const load = (performance.now() - started) / 1000;
try {
  const filler = "A voltage divider lowers a voltage in proportion to its two resistors. ";
  const { timings } = await generateJson(model, {
    messages: [{ role: "user", content: `${filler.repeat(120)}\nExplain this in 150 words.` }],
    schema: {
      type: "object",
      properties: { text: { type: "string" } },
      required: ["text"],
      additionalProperties: false,
    },
    maxTokens: 600,
  });
  const memory =
    process.platform === "win32"
      ? Number(
          execFileSync("powershell", ["-c", `(Get-Process -Id ${model.pid}).WorkingSet64`], {
            encoding: "utf8",
          }),
        ) /
        1024 ** 3
      : 0;
  console.log(
    `${model.name} ${where ?? "graphics"}: load ${load.toFixed(1)} s, reads ${timings.promptPerSecond?.toFixed(0)}/s (${timings.promptTokens}), writes ${timings.outputPerSecond?.toFixed(1)}/s (${timings.outputTokens}), card +${(cards() - before).toFixed(1)} GB, memory ${memory.toFixed(1)} GB`,
  );
} finally {
  model.stop();
}
