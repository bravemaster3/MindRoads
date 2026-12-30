import { serve } from "@hono/node-server";
import * as build from "virtual:react-router/server-build";
import { createApp } from "./app.ts";
import { openAccounts } from "./auth.ts";
import { settingsFrom, type Settings } from "./config.ts";
import { migrate, openDatabase } from "./db.ts";
import { linkMail, mailer, type Post } from "./mail.ts";
import { fillMeanings, openMeaning } from "./meaning.ts";
import { every } from "./rounds.ts";
import { mailRounds } from "./notices.ts";
import { diskStore } from "./store.ts";

const open = (settings: Settings, given?: Post) => {
  const db = openDatabase(settings.DATABASE_URL, settings.DATABASE_CONNECTIONS);
  const { SMTP_URL, MAIL_FROM } = settings;
  const post = given ?? (SMTP_URL && MAIL_FROM ? mailer(SMTP_URL, MAIL_FROM) : undefined);
  const send =
    post && settings.EMAIL_SIGN_IN
      ? (to: string, link: string) => post(linkMail(to, link))
      : undefined;
  return { db, post, accounts: openAccounts(settings, db, send) };
};

export const prepare = async (settings: Settings) => {
  const { db, accounts } = open(settings);
  try {
    const done = await migrate(db, accounts.migrate);
    console.log(done.length ? `database changed: ${done.join(", ")}` : "database is up to date");
  } finally {
    await db.end();
  }
};

/** `assets` is relative to the folder in which the process runs. */
export const start = async (settings: Settings, assets: string, given?: Post) => {
  const { db, post, accounts } = open(settings, given);
  const store = diskStore(settings.CONTENT_DIR);
  const meaning =
    settings.SEARCH_ACROSS_LANGUAGES && settings.MEANING_DIR
      ? await openMeaning(settings.MEANING_DIR)
      : undefined;
  const app = createApp({ settings, db, store, accounts, post, meaning, build, assets });
  const server = serve({ fetch: app.fetch, port: settings.PORT, hostname: "0.0.0.0" }, (at) =>
    console.log(`the hub listens on port ${at.port}`),
  );
  const how = { url: settings.HUB_URL, perDay: settings.MAIL_PER_DAY };
  const rounds = [
    ...(post ? [mailRounds(db, post, how)] : []),
    ...(meaning ? [every(3_000, () => fillMeanings(db, meaning))] : []),
  ];
  const stop = () =>
    new Promise<void>((resolve) => {
      // Finishes what is being answered, then lets go of the database.
      server.close(
        () =>
          void Promise.all(rounds.map((end) => end()))
            .then(() => db.end())
            .then(resolve),
      );
    });
  return { stop };
};

const task = process.argv[2];
if (task === "migrate") await prepare(settingsFrom(process.env));
if (task === "serve") {
  const { stop } = await start(settingsFrom(process.env), "build/client");
  for (const signal of ["SIGTERM", "SIGINT"] as const)
    process.once(signal, () => void stop().then(() => process.exit(0)));
}
