import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Tokenizer } from "@huggingface/tokenizers";
import * as ort from "onnxruntime-web/wasm";
import type { Database } from "./db.ts";

/** Turns a text into numbers. Texts that mean the same get close, in any of 94 languages. */
export interface Meaning {
  of(kind: "query" | "passage", text: string): Promise<number[]>;
}

/** A title, a summary and the outcomes fit in. More would only take longer. */
const LONGEST = 256;
/** The files are in meaning.json. Takes a second or two, and about 500 MB of memory. */
export const openMeaning = async (folder: string): Promise<Meaning> => {
  const file = (name: string) => readFile(join(folder, name));
  const [words, how, program, model] = await Promise.all([
    file("tokenizer.json"),
    file("tokenizer_config.json"),
    file("ort-wasm-simd-threaded.wasm"),
    file("model_quantized.onnx"),
  ]);
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = program;
  const tokenizer = new Tokenizer(
    JSON.parse(words.toString()) as object,
    JSON.parse(how.toString()) as object,
  );
  const session = await ort.InferenceSession.create(model);
  const run = async (text: string) => {
    const all = tokenizer.encode(text).ids;
    // The last one says that the text ends, so it stays.
    const ids = all.length > LONGEST ? [...all.slice(0, LONGEST - 1), all.at(-1)!] : all;
    const row = (value: (id: number) => number) =>
      new ort.Tensor(
        "int64",
        BigInt64Array.from(ids, (id) => BigInt(value(id))),
        [1, ids.length],
      );
    const { last_hidden_state: state } = await session.run({
      input_ids: row((id) => id),
      attention_mask: row(() => 1),
      token_type_ids: row(() => 0),
    });
    const data = state!.data as Float32Array;
    const size = state!.dims[2]!;
    const sum = Array.from({ length: size }, () => 0);
    data.forEach((x, i) => (sum[i % size]! += x));
    const length = Math.hypot(...sum);
    return sum.map((x) => x / length);
  };
  let last: Promise<unknown> = Promise.resolve();
  return {
    // One at a time: the program has one memory. The model was taught with these two words.
    of: (kind, text) => {
      const next = last.then(() => run(`${kind}: ${text}`));
      last = next.catch(() => undefined);
      return next;
    },
  };
};

export const asVector = (numbers: readonly number[]) => `[${numbers.join(",")}]`;

/** Gives a meaning to every roadmap that is new or has changed. Returns how many it did. */
export const fillMeanings = async (db: Database, meaning: Meaning): Promise<number> => {
  const { rows } = await db.query<{ id: string; words: string }>(
    "select id, words from roadmaps where meaning is null order by updated_at desc limit 500",
  );
  for (const { id, words } of rows)
    await db.query("update roadmaps set meaning = $3 where id = $1 and words = $2", [
      id,
      words,
      asVector(await meaning.of("passage", words)),
    ]);
  return rows.length;
};
