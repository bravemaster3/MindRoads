/**
 * Fetches the small model for search in meaning (135 MB), pinned and checked, together with the
 * program that runs it. For the image of the hub, and with `pnpm get:meaning` for this computer.
 */
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const target = process.argv[2] ? resolve(process.argv[2]) : here("../../.cache/meaning");
const { from, files } = JSON.parse(await readFile(here("meaning.json"), "utf8"));
const checksum = (bytes) => createHash("sha256").update(bytes).digest("hex");

await mkdir(target, { recursive: true });
await Promise.all(
  Object.entries(files).map(async ([file, sha256]) => {
    const path = join(target, basename(file));
    const have = await readFile(path).catch(() => null);
    if (have && checksum(have) === sha256) return;
    const answer = await fetch(from + file);
    if (!answer.ok) throw new Error(`${file}: ${answer.status}`);
    const bytes = Buffer.from(await answer.arrayBuffer());
    if (checksum(bytes) !== sha256) throw new Error(`${file} has the wrong checksum`);
    // A file with its real name is always complete.
    await writeFile(`${path}.part`, bytes);
    await rename(`${path}.part`, path);
  }),
);
const program = "ort-wasm-simd-threaded.wasm";
await copyFile(here(`node_modules/onnxruntime-web/dist/${program}`), join(target, program));
console.log(`ready in ${target}`);
