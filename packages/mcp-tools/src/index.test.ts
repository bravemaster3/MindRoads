import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { Step } from "@mindroads/format";
import { beforeEach, expect, it } from "vitest";
import { createAuthoringServer } from "./index.ts";

const sentence = "The station falls around the Earth all the time.";
let client: Client;
let saved: Step[];
beforeEach(async () => {
  saved = [];
  const server = createAuthoringServer(
    {
      requests: () => [
        { id: "r1", topic: "Orbits", language: "English", stepGoal: "Explain", minutes: 10 },
      ],
      saveStep: (_, step) => saved.push(step),
    },
    {
      fetchPage: (url) =>
        Promise.resolve({
          url,
          contentType: "text/html",
          fetchedAt: new Date().toISOString(),
          body: `<html><body><p>${sentence} ${"Filler words here. ".repeat(20)}</p></body></html>`,
        }),
    },
  );
  client = new Client({ name: "test", version: "0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
});

const call = async (name: string, args: object) => {
  const result = await client.callTool({ name, arguments: { ...args } });
  return { failed: result.isError === true, text: (result.content as { text: string }[])[0]!.text };
};
const save = async (quote: string) => {
  const added = JSON.parse((await call("add_source", { url: "https://example.org/a" })).text) as {
    sourceId: string;
  };
  return call("save_step", {
    requestId: "r1",
    sourceIds: [added.sourceId],
    step: {
      title: "Falling",
      predict: { question: "Why does it stay up?", reveal: "It keeps falling." },
      explanation: ["A thrown ball falls. ".repeat(3), "Faster throws land farther. ".repeat(2)],
      practice: {
        prompt: "What if it stops?",
        options: ["Floats", "Drops", "Climbs"],
        correctOption: 2,
        hints: ["What pulls?", "No sideways speed."],
        explanation: "It falls straight down.",
      },
      explainBack: { prompt: "Explain an orbit.", mustMention: ["gravity", "speed"] },
      claims: [
        { text: "It falls all the time", passage: 1, quote },
        { text: "It is a large station", passage: 0, quote: "" },
      ],
    },
  });
};

it("offers only the four narrow tools", async () => {
  const { tools } = await client.listTools();
  expect(tools.map((t) => t.name).sort()).toEqual([
    "add_source",
    "get_authoring_guide",
    "list_requests",
    "save_step",
  ]);
});
it("saves a step whose quote is in the page", async () => {
  expect((await save("falls around the Earth all the time")).failed).toBe(false);
  expect(saved).toHaveLength(1);
});
it("saves nothing when a quote was made up", async () => {
  const result = await save("falls around the Moon all the time");
  expect(result.failed).toBe(true);
  expect(result.text).toContain("not_found");
  expect(saved).toHaveLength(0);
});
