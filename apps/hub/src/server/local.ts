import { existsSync } from "node:fs";
import { appendFile, mkdir } from "node:fs/promises";
import type * as Main from "./main.ts";
import { settingsFrom } from "./config.ts";
import { smallDatabase } from "./testing.ts";

/**
 * The built hub on this computer, without Docker or mail: `pnpm hub`. The link that signs in is
 * written here instead of being sent. HUB_FOLDER chooses where the content is kept.
 */
const folder = process.env["HUB_FOLDER"] ?? "../../.cache/hub";
const port = process.env["PORT"] ?? "4180";
/** From `pnpm get:meaning`. */
const models = "../../.cache/meaning";
await mkdir(folder, { recursive: true });
const base = await smallDatabase(`${folder}/database`);
const settings = settingsFrom({
  // Another address is for trying what happens behind a proxy.
  HUB_URL: process.env["HUB_URL"] ?? `http://localhost:${port}`,
  PORT: port,
  DATABASE_URL: base.url,
  DATABASE_CONNECTIONS: "1",
  CONTENT_DIR: `${folder}/content`,
  SESSION_SECRET: "only for this computer, never for a server",
  SMTP_URL: "smtp://localhost",
  MAIL_FROM: "hub@localhost",
  EMAIL_SIGN_IN: "true",
  // So that a test can come from many addresses.
  TRUSTED_PROXIES: "127.0.0.1,::1",
  MEANING_DIR: existsSync(`${models}/model_quantized.onnx`) ? models : undefined,
  SEARCH_ACROSS_LANGUAGES: "true",
  MODERATORS: "moderator@example.org",
  // To try Google or GitHub here, set these before `pnpm hub`.
  GOOGLE_CLIENT_ID: process.env["GOOGLE_CLIENT_ID"],
  GOOGLE_CLIENT_SECRET: process.env["GOOGLE_CLIENT_SECRET"],
  GITHUB_CLIENT_ID: process.env["GITHUB_CLIENT_ID"],
  GITHUB_CLIENT_SECRET: process.env["GITHUB_CLIENT_SECRET"],
  CONTACT_NAME: "Nobody yet",
  CONTACT_EMAIL: "hub@localhost",
});
const built = new URL("../../build/server/index.js", import.meta.url).href;
const { prepare, start } = (await import(built)) as typeof Main;
await prepare(settings);
await start(settings, "build/client", ({ to, subject, text }) => {
  const link = /https?:\S+/.exec(text)?.[0] ?? "";
  console.log(`mail for ${to}: ${subject}\n  ${link}`);
  return appendFile(`${folder}/mail.txt`, `${to} ${link}\n`);
});
console.log(`\nOpen ${settings.HUB_URL} in your browser. Ctrl + C stops the hub.\n`);
