/**
 * Downloads llama-server and test models to where the desktop app looks for them.
 * For development only: the app will get its own download screen. Every file is pinned and its
 * checksum is verified. A stopped model download continues where it was.
 *
 *   pnpm get:models                 lists the models
 *   pnpm get:models qwen3.5-4b      downloads llama-server and that model
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { runtimeDir } from "./runtime-dir.mjs";

const BUILD = "b13368";
const SERVERS = {
  "win32-x64": [
    "win-cpu-x64.zip",
    "6ddc1b22f4d41c191097cb1474e6ccc64d76f006c2b178cb04c61e64cddc103f",
  ],
  "win32-arm64": [
    "win-cpu-arm64.zip",
    "657c75770f99e64ad1be8714244af0889e68fa77cb12fc080867e497286c7598",
  ],
  "darwin-arm64": [
    "macos-arm64.tar.gz",
    "615d610946ca893197d29d6fe4fced29db4a65aafc06c6883617902cdf8b066c",
  ],
  "linux-x64": [
    "ubuntu-x64.tar.gz",
    "20bc773e5520fd593df1cd7f51d9845f4b7e565296fbda940db739727358ba83",
  ],
  "linux-arm64": [
    "ubuntu-arm64.tar.gz",
    "d8d87879ea308f4f3e6bfcd2ed2b913e39da20d1da890958607be6aa51494580",
  ],
};
const MODELS = {
  "qwen3.5-4b": {
    file: "qwen3.5-4b-q4_k_m.gguf",
    url: "https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/resolve/e87f176479d0855a907a41277aca2f8ee7a09523/Qwen3.5-4B-Q4_K_M.gguf",
    size: 2740937888,
    sha256: "00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4",
  },
  "gemma-4-e4b": {
    file: "gemma-4-e4b-it-q4_k_m.gguf",
    url: "https://huggingface.co/unsloth/gemma-4-E4B-it-GGUF/resolve/bfc15c382204943c3a8fff0c750b94ae2364d7a3/gemma-4-E4B-it-Q4_K_M.gguf",
    size: 4977171584,
    sha256: "85a896a047553e842f25297ee5b031d64ff30147d9c4af17b1e4b394cd1fab87",
  },
};

const sizeOf = async (path) => (existsSync(path) ? (await stat(path)).size : 0);
const checksum = async (path) => {
  const hash = createHash("sha256");
  for await (const part of createReadStream(path)) hash.update(part);
  return hash.digest("hex");
};

/** Writes to `<target>.part` first, so a file with its real name is always complete and verified. */
async function download(url, target, sha256, size) {
  const part = `${target}.part`;
  const have = await sizeOf(part);
  if (!size || have < size) {
    const response = await fetch(url, have ? { headers: { range: `bytes=${have}-` } } : {});
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    const resumed = response.status === 206;
    let done = resumed ? have : 0;
    const total = done + Number(response.headers.get("content-length"));
    const out = createWriteStream(part, { flags: resumed ? "a" : "w" });
    const failed = new Promise((_, reject) => out.once("error", reject));
    failed.catch(() => {});
    let shown = -1;
    for await (const chunk of response.body) {
      if (!out.write(chunk))
        await Promise.race([new Promise((resolve) => out.once("drain", resolve)), failed]);
      done += chunk.length;
      const percent = Math.floor((done / total) * 10) * 10;
      if (percent !== shown) console.log(`  ${(shown = percent)}%`);
    }
    await Promise.race([new Promise((resolve) => out.end(resolve)), failed]);
  }
  if ((await checksum(part)) !== sha256) {
    await rm(part);
    throw new Error(`${url} has the wrong checksum. The download was removed, try again.`);
  }
  await rename(part, target);
}

async function getServer(dir) {
  const target = join(dir, "llama");
  if (existsSync(target)) return console.log(`llama-server: already in ${target}`);
  const key = `${process.platform}-${process.arch}`;
  const found = SERVERS[key];
  if (!found) throw new Error(`llama.cpp ${BUILD} has no ready program for ${key}`);
  const [name, sha256] = found;
  console.log(`llama-server ${BUILD}`);
  const work = await mkdtemp(join(dir, "unpack-"));
  try {
    const archive = join(work, name);
    await download(
      `https://github.com/ggml-org/llama.cpp/releases/download/${BUILD}/llama-${BUILD}-bin-${name}`,
      archive,
      sha256,
    );
    const out = join(work, "out");
    await mkdir(out);
    // Windows has its own tar that reads zip files. Another tar may come first in PATH.
    const tar =
      process.platform === "win32" ? join(process.env.SystemRoot, "System32", "tar.exe") : "tar";
    execFileSync(tar, ["-xf", archive, "-C", out]);
    // Some archives have one folder at the top, others have none.
    const program = /^llama-server(\.exe)?$/;
    const server = (await readdir(out, { recursive: true, withFileTypes: true })).find(
      (entry) => entry.isFile() && program.test(entry.name),
    );
    if (!server) throw new Error("the archive has no llama-server");
    await rename(server.parentPath, target);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

const chosen = process.argv.slice(2);
const unknown = chosen.filter((name) => !Object.hasOwn(MODELS, name));
const dir = runtimeDir();
if (!chosen.length || unknown.length) {
  if (unknown.length) console.error(`Unknown model: ${unknown.join(", ")}`);
  console.log("Usage: pnpm get:models <name> [<name>]\n");
  for (const [name, { size }] of Object.entries(MODELS))
    console.log(`  ${name.padEnd(14)}${(size / 1e9).toFixed(1)} GB`);
  console.log(`\nFiles go to ${dir}`);
  process.exit(unknown.length ? 1 : 0);
}
await mkdir(join(dir, "models"), { recursive: true });
await getServer(dir);
for (const name of chosen) {
  const { file, url, size, sha256 } = MODELS[name];
  const target = join(dir, "models", file);
  if (existsSync(target) && (await checksum(target)) === sha256) {
    console.log(`${name}: already downloaded`);
    continue;
  }
  console.log(name);
  await download(url, target, sha256, size);
}
console.log(`Ready in ${dir}`);
