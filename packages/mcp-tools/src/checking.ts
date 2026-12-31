import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import { lessonsLeft, plannedSteps, type Check, type Fix, type Project } from "@mindroads/engine";
import type { Id, Step } from "@mindroads/format";
import { z } from "zod";
import { partOf, problem, say, type Log } from "./answer.ts";
import { addBuilding, buildInList, type BuildDesk } from "./building.ts";
import { CHECKING_GUIDE } from "./guide.ts";
import { addSorting, sortInList, type SortDesk } from "./sorting.ts";

/** What the app lets the assistant of the learner see and do. Nothing else can be reached. */
export interface Desk extends BuildDesk, SortDesk {
  /** Only roadmaps that the learner asked to have checked. */
  requests(): { check: Check; project: Project }[];
  propose(
    roadmap: Id,
    given: { step: Id; block: unknown; reason: string; weight: Fix["weight"] },
  ): Promise<string | null>;
  looked(roadmap: Id, step: Id, by: string, note: string): Promise<void>;
}
const id = z.string().min(1).max(64);
const lesson = z.int().min(1).max(500).describe("The number of the lesson in the roadmap");
const looks = { readOnlyHint: true, openWorldHint: false };
const proposes = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

/**
 * The tools of the learner's assistant (SPEC 7.6). None can change a finished lesson, publish,
 * delete, see another roadmap, see what the learner answered, or run a command. A proposal and a
 * plan wait for the learner.
 */
export const createLearnerServer = (desk: Desk, log: Log = () => {}): McpServer => {
  const server = new McpServer(
    { name: "mindroads", version: "1" },
    {
      instructions:
        'Tools to check lessons, to make roadmaps and to put exam questions under lessons in Mindroads. Call list_requests first, then get_checking_guide, get_building_guide or get_sorting_guide. When everything is done, say in the language of the user that this window can stay open, and that they can write "next" after they asked for something else in Mindroads. When they write "next" or the like, call list_requests again.',
    },
  );
  const find = (request: string, number: number) => {
    const found = desk.requests().find((r) => r.project.id === request);
    if (!found) return null;
    const plan = plannedSteps(found.project)[number - 1];
    const written = plan && found.project.written[plan.id];
    return plan && written && found.check.lessons.includes(plan.id)
      ? { ...found, step: written.step }
      : null;
  };
  const missing = () => problem("This lesson is not part of a request. Use list_requests.");

  server.registerTool(
    "get_checking_guide",
    {
      description: "How to check lessons in Mindroads. Read this first.",
      inputSchema: {},
      annotations: looks,
    },
    () => {
      log("get_checking_guide", "");
      return say(CHECKING_GUIDE);
    },
  );
  server.registerTool(
    "list_requests",
    {
      description:
        "What the user asked for: roadmaps to build, roadmaps with lessons to check, and exam questions to put under lessons.",
      inputSchema: {},
      annotations: looks,
    },
    () => {
      log("list_requests", "");
      return say([
        ...desk.builds().map(buildInList),
        ...desk.sortings().map(sortInList),
        ...desk.requests().map(({ check, project }) => {
          const left = new Set(lessonsLeft(check));
          return {
            kind: "check",
            request: project.id,
            title: project.scope?.title ?? project.request.topic,
            language: project.request.language,
            level: project.request.level,
            lessonsToCheck: plannedSteps(project).flatMap((s, i) =>
              left.has(s.id) ? [{ lesson: i + 1, title: s.title }] : [],
            ),
          };
        }),
      ]);
    },
  );
  server.registerTool(
    "read_lesson",
    {
      description: "One lesson in full, with its sources and the proposals that wait already.",
      inputSchema: { request: id, lesson },
      annotations: looks,
    },
    ({ request, lesson: number }) => {
      const found = find(request, number);
      if (!found) return missing();
      const { project, check, step } = found;
      log("read_lesson", `${number}. ${step.title}`);
      return say(lessonFor(project, check, step, number));
    },
  );
  server.registerTool(
    "read_source",
    {
      description: "The text that Mindroads read on the page of a source, in parts.",
      inputSchema: { request: id, sourceId: id, part: z.int().min(1).max(20).default(1) },
      annotations: looks,
    },
    ({ request, sourceId, part }) => {
      const own = desk.builds().find((p) => p.id === request);
      const found = desk.requests().find((r) => r.project.id === request);
      // Only what stands under a lesson of the request, not all that was read for the roadmap.
      const asked = found?.check.lessons.some((x) => {
        const written = found.project.written[x];
        return written && sourcesOf(written.step).includes(sourceId);
      });
      const page = own
        ? Object.values(own.pages).find((x) => x.source.id === sourceId)
        : asked
          ? found?.project.pages[sourceId]
          : undefined;
      if (!page?.text) return problem("There is no text of this source here.");
      log("read_source", page.source.title);
      return say({
        title: page.source.title,
        url: page.source.url,
        ...partOf(page.text, part),
      });
    },
  );
  server.registerTool(
    "propose_fix",
    {
      description:
        "Propose a new version of one block. The user sees both and decides. Send the whole block with its id and type, and change only what is wrong. A second proposal for a block replaces the first.",
      inputSchema: {
        request: id,
        lesson,
        block: z.record(z.string(), z.unknown()).describe("The whole block as JSON"),
        reason: z
          .string()
          .min(10)
          .max(600)
          .describe("What was wrong, for the user, in the language of the conversation"),
        weight: z
          .enum(["wrong", "unclear"])
          .describe("wrong: it teaches something false. unclear: it only confuses"),
      },
      annotations: proposes,
    },
    async ({ request, lesson: number, block, reason, weight }) => {
      const found = find(request, number);
      if (!found) return missing();
      const refused = await desk.propose(request, { step: found.step.id, block, reason, weight });
      log("propose_fix", `${number}. ${found.step.title}: ${refused ?? reason}`);
      return refused
        ? problem(`Not saved. ${refused}`)
        : say("Saved. It waits for the user to decide.");
    },
  );
  server.registerTool(
    "finish_lesson",
    {
      description: "Call this when you have read the whole lesson, also when nothing was wrong.",
      inputSchema: {
        request: id,
        lesson,
        checkedBy: z.string().min(2).max(60).describe("Your own model name and version"),
        note: z.string().max(600).describe("One or two sentences for the user on what you found"),
      },
      annotations: proposes,
    },
    async ({ request, lesson: number, checkedBy, note }) => {
      const found = find(request, number);
      if (!found) return missing();
      await desk.looked(request, found.step.id, checkedBy, note);
      log("finish_lesson", `${number}. ${found.step.title}`);
      const after = desk.requests().find((r) => r.project.id === request);
      const left = after ? lessonsLeft(after.check).length : 0;
      return say(
        left ? `Saved. ${left} lessons are left.` : "Saved. That was the last lesson. All done.",
      );
    },
  );
  addBuilding(server, desk, log);
  addSorting(server, desk, log);
  return server;
};

const sourcesOf = (step: Step) => [
  ...new Set([
    ...step.claims.flatMap((c) => c.evidence.map((e) => e.sourceId)),
    ...step.blocks.flatMap((b) => (b.type === "resource" ? [b.sourceId] : [])),
  ]),
];

const lessonFor = (p: Project, check: Check, step: Step, number: number) => ({
  lesson: number,
  title: step.title,
  goal: step.goal,
  blocks: step.blocks,
  // What the lesson says, and the words on the page that were found for it.
  facts: step.claims.map((c) => ({
    id: c.id,
    text: c.text,
    status: c.status,
    quotes: c.evidence.map((e) => ({ sourceId: e.sourceId, quote: e.quote })),
  })),
  sources: sourcesOf(step).flatMap((x) => {
    const page = p.pages[x];
    return page
      ? [{ sourceId: x, title: page.source.title, url: page.source.url, canBeRead: !!page.text }]
      : [];
  }),
  ...(check.wanted?.[step.id] ? { changeWantedByTheUser: check.wanted[step.id] } : {}),
  correctionsByTheUser: (p.corrections?.[step.id] ?? []).map((c) => c.text),
  waitingProposals: check.fixes
    .filter((f) => f.step === step.id && f.state === "open")
    .map((f) => ({ block: f.after, reason: f.reason })),
  refusedByTheUser: check.fixes
    .filter((f) => f.step === step.id && f.state === "left")
    .map((f) => f.reason),
});

/**
 * One message in, one answer out. Every message stands alone, so the app may be closed and opened
 * while the assistant works. Null when the message wants no answer.
 */
export const answerTo = async (make: () => McpServer, line: string): Promise<string | null> => {
  const message = JSON.parse(line) as JSONRPCMessage;
  if (!("method" in message) || !("id" in message)) return null;
  const server = make();
  try {
    return await new Promise<string>((resolve, reject) => {
      const transport: Parameters<McpServer["connect"]>[0] = {
        start: () => Promise.resolve(),
        close: () => Promise.resolve(),
        send: (out) => {
          if ("id" in out && !("method" in out)) resolve(JSON.stringify(out));
          return Promise.resolve();
        },
      };
      server
        .connect(transport)
        .then(() => transport.onmessage?.(message))
        .catch(reject);
    });
  } finally {
    await server.close();
  }
};
