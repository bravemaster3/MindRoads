/**
 * Does a model know what kind of subject a topic is? Everything after it depends on the answer: a
 * wrong one gives a baker Python code. Takes about half a minute for each model.
 *
 *   pnpm eval:subjects gemma-4-e2b qwen3.5-4b
 */
import { ScopeDraft, scopeMessages, SUBJECTS } from "../../packages/engine/src/plan.prompt.ts";
import { jsonSchemaOf } from "../../packages/engine/src/step-draft.ts";
import { generateJson } from "@mindroads/providers";
import { startLocalModel } from "./local-model.ts";

const topics: [topic: string, language: string, right: string][] = [
  ["Faire son pain au levain", "fr", "craft"],
  ["Tricoter une écharpe", "fr", "craft"],
  ["Cuidar un huerto en casa", "es", "craft"],
  ["La Révolution française", "fr", "knowledge"],
  ["Stoicism", "en", "knowledge"],
  ["How vaccines work", "en", "knowledge|maths_science"],
  ["Schwarze Löcher verstehen", "de", "knowledge|maths_science"],
  ["Statistics for beginners", "en", "maths_science"],
  ["Sensors and electronics", "en", "maths_science"],
  ["SQL for analysing data", "en", "programming"],
  ["Python pour débutants", "fr", "programming"],
  ["Rust ownership", "en", "programming"],
  ["Geospatial development with Python", "en", "programming"],
  ["Apprendre le piano", "fr", "music"],
  ["Jazz piano chords", "en", "music"],
  ["Espagnol pour voyager", "fr", "language"],
  ["Svenska för nybörjare", "en", "language"],
];
/** The answer up to the subject. The rest of it comes later and changes nothing. */
const { properties } = jsonSchemaOf(ScopeDraft) as { properties: Record<string, unknown> };
const required = ["risk", "field", "subject"];
const schema = {
  type: "object",
  properties: Object.fromEntries(required.map((key) => [key, properties[key]])),
  required,
  additionalProperties: false,
};
for (const name of process.argv.slice(2)) {
  const model = await startLocalModel(name);
  const wrong: string[] = [];
  try {
    for (const [topic, language, right] of topics) {
      const messages = scopeMessages({ topic, language, level: "starter", depth: "quick" });
      const { value } = await generateJson(model, { messages, schema, maxTokens: 300 });
      const got = SUBJECTS[(value as { subject: keyof typeof SUBJECTS }).subject];
      if (!right.split("|").includes(got)) wrong.push(`${topic}: ${got}`);
    }
  } finally {
    model.stop();
  }
  console.log(`${name}: ${topics.length - wrong.length} of ${topics.length}`, wrong.join("; "));
}
