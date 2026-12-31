/**
 * Windows does not replace a program that runs, and an assistant such as Claude Code keeps the one
 * of the app running for as long as its window is open. But it can be renamed. So the old one steps
 * aside before the app is built, and the window goes on with it.
 */
import { existsSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const target =
  process.env.CARGO_TARGET_DIR ??
  fileURLToPath(new URL("../apps/desktop/src-tauri/target", import.meta.url));
const folder = join(target, "debug");
const program = join(folder, "mindroads.exe");
if (process.platform === "win32" && existsSync(folder)) {
  for (const name of readdirSync(folder).filter((x) => /^mindroads-old-\d+\.exe$/.test(x)))
    try {
      rmSync(join(folder, name));
    } catch {
      // Still in use.
    }
  if (existsSync(program))
    try {
      renameSync(program, join(folder, `mindroads-old-${Date.now()}.exe`));
    } catch (error) {
      console.error(`The old program could not step aside: ${error.message}`);
    }
}
