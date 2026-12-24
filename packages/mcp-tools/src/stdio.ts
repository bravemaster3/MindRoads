/**
 * Phase 0 only: runs the authoring tools as a Node process so the protocol, schemas and checks
 * can be tried with a real assistant. The product hosts them behind a Rust launcher (SPEC 7.6).
 *
 * Usage: tsx stdio.ts <request.json> <output folder>
 */
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { nodePageFetcher } from "@mindroads/host/node";
import { createAuthoringServer, type BuildRequest } from "./index.ts";

const [requestFile, outDir] = process.argv.slice(2);
if (!requestFile || !outDir) throw new Error("usage: stdio.ts <request.json> <output folder>");
mkdirSync(outDir, { recursive: true });
const request = JSON.parse(readFileSync(requestFile, "utf8")) as BuildRequest;
const started = Date.now();

const server = createAuthoringServer(
  {
    requests: () => [request],
    saveStep: (_, step, sources) =>
      writeFileSync(join(outDir, "step.json"), JSON.stringify({ step, sources }, null, 2)),
  },
  nodePageFetcher(),
  (tool, detail) =>
    appendFileSync(
      join(outDir, "log.txt"),
      `${((Date.now() - started) / 1000).toFixed(1)}s ${tool} ${detail}\n`,
    ),
);
await server.connect(new StdioServerTransport());
