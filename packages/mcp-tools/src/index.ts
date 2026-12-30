import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { STEP_WRITER_GUIDE, StepDraft, buildStep, type Passage } from "@mindroads/engine";
import { newId, type Source, type Step } from "@mindroads/format";
import type { PageFetcher } from "@mindroads/host";
import { extractPage } from "@mindroads/retrieval";

export interface BuildRequest {
  id: string;
  topic: string;
  language: string;
  stepGoal: string;
  minutes: number;
}

export interface AuthoringStore {
  requests(): BuildRequest[];
  saveStep(requestId: string, step: Step, sources: Source[]): void;
}

const MAX_SOURCE_TEXT = 30_000;
const say = (value: unknown) => ({
  content: [
    { type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value) },
  ],
});
const problem = (text: string) => ({ ...say(text), isError: true });

/**
 * The narrow set of tools an outside assistant gets. None of them can publish, delete, read
 * other roadmaps, read learner data or run a command (SPEC 7.6). The outline and whole roadmap
 * tools arrive in Phase 4.
 */
export const createAuthoringServer = (
  store: AuthoringStore,
  fetcher: PageFetcher,
  log: (tool: string, detail: string) => void = () => {},
): McpServer => {
  const server = new McpServer({ name: "mindroads", version: "0.0.0" });
  const sources = new Map<string, { source: Source; passage: Passage }>();

  server.registerTool(
    "get_authoring_guide",
    { description: "How to write a Mindroads step. Read this first.", inputSchema: {} },
    () => {
      log("get_authoring_guide", "");
      return say(
        `${STEP_WRITER_GUIDE}\n\nIn save_step, "passage" is the position of the source in sourceIds, counting from 1.`,
      );
    },
  );

  server.registerTool(
    "list_requests",
    { description: "What the user asked Mindroads to build.", inputSchema: {} },
    () => {
      log("list_requests", "");
      return say(store.requests());
    },
  );

  server.registerTool(
    "add_source",
    {
      description:
        "Give the address of a page. Mindroads fetches it and returns its text and a sourceId. Quotes must come from this text.",
      inputSchema: { url: z.url().max(2000) },
    },
    async ({ url }) => {
      log("add_source", url);
      try {
        const page = await fetcher.fetchPage(url);
        const { title, text } = extractPage(page.body);
        if (text.length < 200)
          return problem("The page has too little readable text. Try another.");
        const id = newId();
        const usable = text.slice(0, MAX_SOURCE_TEXT);
        const source: Source = {
          id,
          url: page.url,
          title: title || page.url,
          kind: "other",
          accessed: page.fetchedAt,
        };
        sources.set(id, { source, passage: { sourceId: id, title: source.title, text: usable } });
        return say({
          sourceId: id,
          title: source.title,
          cut: text.length > usable.length,
          text: usable,
        });
      } catch (error) {
        return problem(
          `Could not read the page: ${error instanceof Error ? error.message : "unknown"}`,
        );
      }
    },
  );

  server.registerTool(
    "save_step",
    {
      description:
        "Save one step. Every quote is looked up in the fetched pages by code. If a quote is not found, nothing is saved and the problems are returned.",
      inputSchema: {
        requestId: z.string().max(64),
        sourceIds: z.array(z.string().max(64)).max(20),
        step: StepDraft,
      },
    },
    ({ requestId, sourceIds, step }) => {
      const request = store.requests().find((r) => r.id === requestId);
      const used = sourceIds.map((id) => sources.get(id));
      const reject = (text: string) => {
        log("save_step", `rejected: ${text}`);
        return problem(text);
      };
      if (!request) return reject("There is no request with this id. Use list_requests.");
      const known = used.filter((s) => s !== undefined);
      if (known.length !== used.length) return reject("Unknown sourceId. Use add_source first.");
      const built = buildStep(
        step,
        request.stepGoal,
        request.minutes,
        known.map((s) => s.passage),
      );
      if (!built.ok) return reject(`Not saved. Fix these: ${built.errors.join("; ")}`);
      if (built.dropped.length > 0)
        return reject(`Not saved. Fix these: ${built.dropped.join("; ")}`);
      const bad = built.quotes.filter(
        (q) => q.result !== "exact" && q.result !== "close" && q.result !== "none_given",
      );
      if (bad.length > 0)
        return reject(
          `Not saved. These quotes failed: ${bad.map((q) => `"${q.quote}" (${q.result})`).join("; ")}. Copy the exact words, or use passage 0 with an empty quote.`,
        );
      store.saveStep(
        requestId,
        built.step,
        known.map((s) => s.source),
      );
      const sourced = built.step.claims.filter((c) => c.evidence.length > 0).length;
      log("save_step", `saved, ${sourced}/${built.step.claims.length} claims with a quote`);
      return say(`Saved. ${sourced} of ${built.step.claims.length} facts have a matched quote.`);
    },
  );
  return server;
};
