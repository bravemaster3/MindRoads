import { describe, expect, it } from "vitest";
import type { ServerBuild } from "react-router";
import { createApp, type Parts } from "./app.ts";

/** One page with a form, instead of the whole built site. It answers with the address it sees. */
const build = {
  entry: { module: { default: () => new Response("page") } },
  routes: {
    form: {
      id: "form",
      path: "form",
      module: { action: ({ request }: { request: Request }) => new Response(request.url) },
    },
  },
  assets: { entry: { imports: [], module: "" }, routes: {}, url: "", version: "1" },
  assetsBuildDirectory: "",
  basename: "/",
  publicPath: "/",
  future: {},
  isSpaMode: false,
  prerender: [],
  routeDiscovery: { mode: "initial" },
  ssr: true,
} as unknown as ServerBuild;
const app = createApp({
  settings: { HUB_URL: "https://roads.example.org", TRUSTED_PROXIES: [] },
  build,
} as unknown as Parts);
/** As a proxy passes it on: the visitor spoke https with it, and it speaks http with the hub. */
const send = (origin: string) =>
  app.request(
    "http://roads.example.org/form?a=1",
    { method: "POST", headers: { origin }, body: new URLSearchParams({ age: "on" }) },
    { incoming: { socket: { remoteAddress: "172.18.0.1" } } },
  );

describe("a form behind a proxy that speaks https with the visitors", () => {
  it("is accepted, and the page sees the public address", async () => {
    const answer = await send("https://roads.example.org");
    expect(await answer.text()).toBe("https://roads.example.org/form?a=1");
    expect(answer.status).toBe(200);
  });
  it("is refused when it stands on another site", async () => {
    expect((await send("https://evil.example")).status).toBe(403);
    expect((await send("http://roads.example.org")).status).toBe(403);
  });
});
