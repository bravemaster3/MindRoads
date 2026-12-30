/** The folder where the desktop app looks for llama-server and models. Same rule as model.rs. */
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export function runtimeDir() {
  if (process.env.MINDROADS_RUNTIME_DIR) return process.env.MINDROADS_RUNTIME_DIR;
  const config = new URL("../apps/desktop/src-tauri/tauri.conf.json", import.meta.url);
  const { identifier } = JSON.parse(readFileSync(config, "utf8"));
  const data =
    process.platform === "win32"
      ? (process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"))
      : process.platform === "darwin"
        ? join(homedir(), "Library", "Application Support")
        : process.env.XDG_DATA_HOME || join(homedir(), ".local", "share");
  return join(data, identifier, "runtime");
}
