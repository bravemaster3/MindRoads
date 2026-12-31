import { getConnInfo } from "@hono/node-server/conninfo";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createRequestHandler, RouterContextProvider, type ServerBuild } from "react-router";
import { EXAM_LIMITS, RoadmapFileError, readRoadmapFile } from "@mindroads/format";
import { dropApp, finishLink, personOfApp, startLink } from "./apps.ts";
import { proxies, visitorOf } from "./address.ts";
import type { Accounts } from "./auth.ts";
import type { Settings } from "./config.ts";
import { hub, type Hub } from "./context.ts";
import { keepDraft } from "./drafts.ts";
import { keepExams } from "./exams.ts";
import { keep } from "./kept.ts";
import { perHour } from "./limits.ts";
import type { Meaning } from "./meaning.ts";
import type { Database } from "./db.ts";
import type { Post } from "./mail.ts";
import { stopMail, unread } from "./notices.ts";
import { read } from "./sharing.ts";
import type { Store } from "./store.ts";
import { closeWish, openWishes } from "./wishes.ts";

/** Above what a roadmap file may weigh, for the rest of the form around it. */
const LARGEST = 1_200_000;

export interface Parts {
  settings: Settings;
  db: Database;
  store: Store;
  accounts: Accounts;
  post?: Post | undefined;
  meaning?: Meaning | undefined;
  build: ServerBuild;
  /** The folder with the built scripts and styles, from where the process was started. */
  assets?: string;
}

/**
 * The request with the address that visitors see. A proxy speaks https with them and http with the
 * hub, and React Router refuses every form when the two differ. Who sent the form was checked before.
 */
const atPublicAddress = (request: Request, own: string): Request => {
  const from = new URL(request.url);
  const to = new URL(own);
  to.pathname = from.pathname;
  to.search = from.search;
  return new Request(to, request);
};

export const createApp = ({
  settings,
  db,
  store,
  accounts,
  post,
  meaning,
  build,
  assets,
}: Parts) => {
  const isProxy = proxies(settings.TRUSTED_PROXIES);
  const own = new URL(settings.HUB_URL).origin;
  const page = createRequestHandler(build);
  const direct = (c: Parameters<typeof getConnInfo>[0]) =>
    getConnInfo(c).remote.address ?? "0.0.0.0";
  const app = new Hono();

  app.get("/healthz", (c) => c.text("ok"));
  app.get("/readyz", async (c) => {
    try {
      await Promise.all([db.query("select 1 from migrations limit 1"), store.check()]);
      return c.text("ready");
    } catch (error) {
      console.error("not ready:", error instanceof Error ? error.message : error);
      return c.text("not ready", 503);
    }
  });

  app.use(async (c, next) => {
    await next();
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "strict-origin-when-cross-origin");
    c.header("X-Frame-Options", "DENY");
    if (own.startsWith("https:")) c.header("Strict-Transport-Security", "max-age=31536000");
  });
  // Mail programs press this themselves (RFC 8058), so it comes from no site. The key is the proof.
  app.post("/mail/stop", async (c) => {
    await stopMail(db, c.req.query("key") ?? "");
    return c.redirect("/mail/stop?done", 303);
  });
  // From the app, so there is no page and no cookie. It grants nothing: see drafts.ts.
  const mayDraft = perHour(20);
  app.post("/api/v1/drafts", bodyLimit({ maxSize: LARGEST }), async (c) => {
    if (!mayDraft(visitorOf(direct(c), c.req.header("x-forwarded-for"), isProxy)))
      return c.json({ error: "too_many" }, 429);
    const file = new Uint8Array(await c.req.arrayBuffer());
    try {
      await readRoadmapFile(file);
    } catch {
      return c.json({ error: "invalid" }, 400);
    }
    const id = await keepDraft(db, file);
    if (!id) return c.json({ error: "too_many" }, 503);
    return c.json({ url: `${own}/share?draft=${id}` });
  });
  // The app on a computer. Its key comes in a header, never as a cookie, so another site cannot use it.
  const mayStart = perHour(20);
  app.post("/api/v1/app/start", bodyLimit({ maxSize: 1000 }), async (c) => {
    if (!mayStart(visitorOf(direct(c), c.req.header("x-forwarded-for"), isProxy)))
      return c.json({ error: "too_many" }, 429);
    const made = await startLink(db, (await c.req.text()).slice(0, 200));
    if (!made) return c.json({ error: "too_many" }, 503);
    return c.json({ ...made, url: `${own}/connect?code=${made.code}` });
  });
  app.post("/api/v1/app/finish", bodyLimit({ maxSize: 1000 }), async (c) => {
    const answer = await finishLink(db, await c.req.text());
    if (answer === null) return c.json({ error: "too_late" }, 410);
    return answer === "waiting" ? c.json({ waiting: true }, 202) : c.json(answer);
  });
  app.get("/api/v1/app/me", async (c) => {
    const person = await personOfApp(db, c.req.header("authorization"));
    if (!person) return c.json({ error: "signed_out" }, 401);
    const { name, email, profile } = person;
    return c.json({ name, email, news: await unread(db, profile) });
  });
  app.post("/api/v1/app/keep", bodyLimit({ maxSize: LARGEST }), async (c) => {
    const person = await personOfApp(db, c.req.header("authorization"));
    if (!person) return c.json({ error: "signed_out" }, 401);
    try {
      const key = await keep(db, person.profile, new Uint8Array(await c.req.arrayBuffer()));
      return key ? c.json({ path: `/kept/${key}` }) : c.json({ error: "too_many" }, 409);
    } catch (error) {
      if (error instanceof RoadmapFileError) return c.json({ error: "invalid" }, 400);
      throw error;
    }
  });
  // Large, and unpacked in memory. So one at a time, and few for each address.
  const mayExams = perHour(30);
  let reading: Promise<unknown> = Promise.resolve();
  app.post(
    "/api/v1/app/exams",
    async (c, next) => {
      // Before the body is read, so that a stranger cannot send much.
      if (!(await personOfApp(db, c.req.header("authorization"))))
        return c.json({ error: "signed_out" }, 401);
      if (!mayExams(visitorOf(direct(c), c.req.header("x-forwarded-for"), isProxy)))
        return c.json({ error: "too_many" }, 429);
      return next();
    },
    bodyLimit({ maxSize: EXAM_LIMITS.packed }),
    async (c) => {
      const person = await personOfApp(db, c.req.header("authorization"));
      if (!person) return c.json({ error: "signed_out" }, 401);
      const file = new Uint8Array(await c.req.arrayBuffer());
      const turn = reading.then(() => keepExams(db, person.profile, file));
      reading = turn.catch(() => undefined);
      try {
        const done = await turn;
        if (done === "none") return c.json({ error: "no_roadmap" }, 404);
        return done === "kept" ? c.json({ done: true }) : c.json({ error: "too_many" }, 409);
      } catch (error) {
        // The database has a code of five letters. Everything else is about the file.
        if (error instanceof Error && "severity" in error) throw error;
        return c.json({ error: "invalid" }, 400);
      }
    },
  );
  app.get("/api/v1/app/wishes", async (c) => {
    const person = await personOfApp(db, c.req.header("authorization"));
    if (!person) return c.json({ error: "signed_out" }, 401);
    return c.json(await openWishes(db, person.profile));
  });
  app.post("/api/v1/app/wishes", bodyLimit({ maxSize: 1000 }), async (c) => {
    const person = await personOfApp(db, c.req.header("authorization"));
    if (!person) return c.json({ error: "signed_out" }, 401);
    const [id = "", state] = (await c.req.text()).split(" ");
    if (state !== "done" && state !== "declined") return c.json({ error: "invalid" }, 400);
    return c.json({ done: await closeWish(db, person.profile, id, state) });
  });
  app.post("/api/v1/app/leave", async (c) => {
    const person = await personOfApp(db, c.req.header("authorization"));
    if (person) await dropApp(db, person.profile, person.id);
    return c.json({ done: true });
  });
  // A form on another site must not act for somebody who is signed in here.
  app.use(async (c, next) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(c.req.method) && c.req.header("origin") !== own)
      return c.text("This request came from another site.", 403);
    return next();
  });
  app.use(bodyLimit({ maxSize: LARGEST }));

  if (assets)
    app.use(
      "/assets/*",
      serveStatic({
        root: assets,
        // Their names change with their content.
        onFound: (_path, c) => c.header("Cache-Control", "public, max-age=31536000, immutable"),
      }),
    );

  if (assets)
    for (const file of ["/theme.js", "/icon.svg"]) app.get(file, serveStatic({ root: assets }));

  /** The same request, with an address that the visitor could not choose. */
  const asked = (request: Request, direct: string) => {
    const headers = new Headers(request.headers);
    headers.set(
      "x-client-address",
      visitorOf(direct, headers.get("x-forwarded-for") ?? undefined, isProxy),
    );
    return new Request(request, { headers });
  };

  app.all("/api/auth/*", (c) => accounts.auth.handler(asked(c.req.raw, direct(c))));
  app.get("/api/v1/roadmaps/:id", async (c) => {
    const found = await read({ db, store }, c.req.param("id"));
    if (!found) return c.json({ error: "not_found" }, 404);
    const { card, versions, content } = found;
    c.header("Cache-Control", "public, max-age=60");
    return c.json({ card, versions, content });
  });
  app.all("*", (c) => {
    const context = new RouterContextProvider();
    context.set(hub, { settings, db, store, accounts, post, meaning } satisfies Hub);
    return page(atPublicAddress(asked(c.req.raw, direct(c)), own), context);
  });
  app.onError((error, c) => {
    console.error(error);
    return c.text("Something went wrong here. Please try again.", 500);
  });
  return app;
};
