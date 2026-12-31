import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  MOST_DOUBT,
  MOST_HOMES,
  plannedSteps,
  questionsLeft,
  shortCase,
  type GivenHome,
  type PaperQuestion,
  type Project,
  type Sorting,
} from "@mindroads/engine";
import type { Id } from "@mindroads/format";
import { z } from "zod";
import { problem, say, type Log } from "./answer.ts";
import { SORTING_GUIDE } from "./guide.ts";

/** Old exams whose questions the learner asked to have put under the lessons. */
export interface SortDesk {
  sortings(): { sorting: Sorting; project: Project; questions: readonly PaperQuestion[] }[];
  /** Says what could not be saved. The rest is saved. */
  sort(
    roadmap: Id,
    by: string,
    homes: readonly GivenHome[],
  ): Promise<{ problems: string[]; left: number }>;
}
const BATCH = 40;
const id = z.string().min(1).max(64);

export const sortInList = ({
  sorting,
  project,
  questions,
}: ReturnType<SortDesk["sortings"]>[0]) => ({
  kind: "exam questions",
  request: project.id,
  title: project.scope?.title ?? project.request.topic,
  questionsToSort: questionsLeft(sorting, project, questions).size,
});

export const addSorting = (server: McpServer, desk: SortDesk, log: Log) => {
  const find = (request: string) => desk.sortings().find((s) => s.project.id === request);
  const missing = () => problem("Nobody asked to sort questions here. Use list_requests.");
  server.registerTool(
    "get_sorting_guide",
    {
      description:
        "How to put questions of old exams under lessons, and the lessons of the roadmap. Read this before read_questions.",
      inputSchema: { request: id },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ request }) => {
      const found = find(request);
      if (!found) return missing();
      log("get_sorting_guide", "");
      const lessons = plannedSteps(found.project).map(
        (s, i) => `${i + 1}. ${s.title}: ${s.goal} (${s.topics.map((x) => x.label).join(", ")})`,
      );
      return say(`${SORTING_GUIDE}\n\nThe lessons\n${lessons.join("\n")}`);
    },
  );
  server.registerTool(
    "read_questions",
    {
      description: `The next questions that have no lesson yet, at most ${BATCH}.`,
      inputSchema: { request: id },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ request }) => {
      const found = find(request);
      if (!found) return missing();
      const left = questionsLeft(found.sorting, found.project, found.questions);
      log("read_questions", String(left.size));
      return say({
        left: left.size,
        questions: [...left].slice(0, BATCH).map(([question, q]) => ({
          question,
          text: shortCase(q.text),
          options: q.options,
          official: q.right.map((x) => q.options[x]),
          ...(q.picture ? { hasPicture: true } : {}),
        })),
      });
    },
  );
  server.registerTool(
    "save_homes",
    {
      description: "Save which lessons the questions belong to. Send a whole batch in one call.",
      inputSchema: {
        request: id,
        sortedBy: z.string().min(2).max(60).describe("Your own model name and version"),
        homes: z
          .array(
            z.object({
              question: id.describe("The code from read_questions"),
              lessons: z
                .array(z.int().min(1).max(500))
                .max(MOST_HOMES)
                .describe("Numbers of lessons, the best first. Empty when none fits"),
              doubt: z
                .string()
                .max(MOST_DOUBT)
                .optional()
                .describe("Only when the official answer seems wrong or old: why, in short"),
            }),
          )
          .min(1)
          .max(BATCH * 2),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async ({ request, sortedBy, homes }) => {
      if (!find(request)) return missing();
      const { problems, left } = await desk.sort(request, sortedBy, homes);
      log("save_homes", `${homes.length - problems.length}, ${left}`);
      const end = left
        ? `${left} questions are left. Call read_questions.`
        : "That was the last question. All done.";
      const text = [`Saved ${homes.length - problems.length}.`, ...problems, end].join("\n");
      return problems.length === homes.length ? problem(text) : say(text);
    },
  );
};
