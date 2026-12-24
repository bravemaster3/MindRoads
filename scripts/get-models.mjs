/**
 * Downloads llama-server and test models to where the desktop app looks for them.
 * For development: people download inside the app. Every file is pinned and its
 * checksum is verified. A stopped model download continues where it was.
 *
 *   pnpm get:models                 lists the models
 *   pnpm get:models qwen3.5-4b      downloads llama-server and that model
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { runtimeDir } from "./runtime-dir.mjs";

/** The same list as the app uses. */
const { build, programs, models } = JSON.parse(
  await readFile(new URL("../apps/desktop/src/models.json", import.meta.url), "utf8"),
);
const MODELS = Object.fromEntries(models.map((m) => [m.id, m]));
const SYSTEMS = { win32: "windows", darwin: "macos", linux: "linux" };
const PROCESSORS = { x64: "x86_64", arm64: "aarch64" };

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
  const target = join(dir, `llama-${build}`);
  if (existsSync(target)) return console.log(`llama-server: already in ${target}`);
  const key = `${SYSTEMS[process.platform]}-${PROCESSORS[process.arch]}`;
  const found = programs[key];
  if (!found) throw new Error(`llama.cpp ${build} has no ready program for ${key}`);
  console.log(`llama-server ${build}`);
  const work = await mkdtemp(join(dir, "unpack-"));
  try {
    const archive = join(work, "program");
    await download(found.url, archive, found.sha256);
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
