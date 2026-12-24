/**
 * Says what this computer still needs for development, and how to get it. It installs nothing.
 * Uses only Node, so it runs before `pnpm install`: node scripts/check-setup.mjs
 */
import { execSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { freemem } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { runtimeDir } from "./runtime-dir.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const { platform } = process;
const run = (command) => {
  try {
    return execSync(command, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
      .trim()
      .split("\n")[0];
  } catch {
    return "";
  }
};
const major = (version) => Number(/\d+/.exec(version)?.[0] ?? 0);
const how = (windows, mac, linux) =>
  platform === "win32" ? windows : platform === "darwin" ? mac : linux;

let missing = 0;
const required = (name, found, fix) => {
  console.log(found ? `ok       ${name}: ${found}` : `MISSING  ${name}\n           ${fix}`);
  if (!found) missing += 1;
};
const optional = (name, found, fix) =>
  console.log(found ? `ok       ${name}: ${found}` : `optional ${name}\n           ${fix}`);

required(
  "Node 24 or newer",
  major(process.version) >= 24 && process.version,
  how("winget install --id OpenJS.NodeJS.24 -e", "https://nodejs.org", "https://nodejs.org"),
);
const wanted = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).packageManager.replace(
  "pnpm@",
  "",
);
const pnpm = run("pnpm --version");
required(
  `pnpm ${major(wanted)}`,
  major(pnpm) === major(wanted) && pnpm,
  `npm install -g pnpm@${wanted}`,
);
required(
  "Rust",
  run("rustc --version") && run("cargo --version"),
  how("winget install --id Rustlang.Rustup -e", "https://rustup.rs", "https://rustup.rs"),
);
const vswhere = `"${process.env["ProgramFiles(x86)"]}\\Microsoft Visual Studio\\Installer\\vswhere.exe"`;
const cpp = "Microsoft.VisualStudio.Component.VC.Tools";
required(
  "System packages for Tauri",
  how(
    () =>
      run(
        `${vswhere} -products * -requiresAny -requires ${cpp}.x86.x64 ${cpp}.ARM64 -property displayName`,
      ),
    () => run("xcode-select -p"),
    () => run("pkg-config --modversion webkit2gtk-4.1") && "webkit2gtk found",
  )(),
  how("C++ build tools, see docs/SETUP.md", "xcode-select --install", "see docs/SETUP.md"),
);
const installed = existsSync(join(root, "node_modules", ".modules.yaml"));
required("Project packages", installed && "installed", "pnpm install");

let browser = "";
if (installed) {
  const { chromium } = await import("@playwright/test");
  if (existsSync(chromium.executablePath())) browser = "Chromium installed";
}
optional(
  "Browser for pnpm test:screens",
  browser,
  how(
    "pnpm exec playwright install chromium (or set PW_CHANNEL=msedge)",
    "pnpm exec playwright install chromium",
    "pnpm exec playwright install --with-deps chromium",
  ),
);
const dir = runtimeDir();
const program =
  (existsSync(dir) ? readdirSync(dir) : []).find((name) => /^llama(-b\d+)?$/.test(name)) ?? "llama";
const server = join(dir, program, platform === "win32" ? "llama-server.exe" : "llama-server");
const models = existsSync(join(dir, "models"))
  ? readdirSync(join(dir, "models")).filter((name) => name.endsWith(".gguf"))
  : [];
optional(
  "Local model for the writer",
  existsSync(server) && models.join(", "),
  `pnpm get:models (looked in ${dir})`,
);
if (/onedrive|dropbox|google drive|icloud/i.test(root) && !process.env.CARGO_TARGET_DIR)
  console.log(
    "warning  This folder seems to be synced. Set CARGO_TARGET_DIR to a folder outside it.",
  );
console.log(
  `\nFree memory: ${(freemem() / 2 ** 30).toFixed(1)} GB. A local model needs about 6 GB.`,
);
console.log(missing ? `${missing} required things are missing.` : "Ready to develop.");
process.exit(missing ? 1 : 0);
