import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";

/** Where the desktop app looks too (see scripts/get-models.mjs). */
const runtime =
  process.env["MINDROADS_RUNTIME_DIR"] ??
  {
    win32: join(process.env["LOCALAPPDATA"] ?? "", "io.github.bravemaster3.mindroads/runtime"),
    darwin: join(homedir(), "Library/Application Support/io.github.bravemaster3.mindroads/runtime"),
  }[process.platform as "win32" | "darwin"] ??
  join(homedir(), ".local/share/io.github.bravemaster3.mindroads/runtime");

const freePort = () =>
  new Promise<number>((resolve) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => resolve(typeof address === "object" && address ? address.port : 0));
    });
  });

/** Starts llama-server like the desktop core does, and speaks to it like the core does. */
export const startLocalModel = async (part: string, processorOnly = false) => {
  const name = readdirSync(join(runtime, "models")).find((n) => n.includes(part));
  if (!name) throw new Error(`no model with "${part}" in its name in ${runtime}`);
  const port = await freePort();
  const key = randomBytes(16).toString("hex");
  const { build } = JSON.parse(readFileSync("apps/desktop/src/models.json", "utf8")) as {
    build: string;
  };
  const folder = [`llama-${build}`, "llama"].map((d) => join(runtime, d)).find(existsSync);
  if (!folder) throw new Error("there is no model program. Run pnpm get:models <name>");
  const child = spawn(
    join(folder, process.platform === "win32" ? "llama-server.exe" : "llama-server"),
    [
      "--model",
      join(runtime, "models", name),
      "--host",
      "127.0.0.1",
      "--port",
      String(port),
    ].concat(
      ["--ctx-size", "16384", "--parallel", "1", "--offline", "--no-ui"],
      processorOnly ? ["--device", "none"] : [],
    ),
    { stdio: "ignore", env: { ...process.env, LLAMA_API_KEY: key } },
  );
  let wanted = true;
  child.on("exit", (code, signal) => {
    if (wanted) console.error(`the model program ended by itself: ${code ?? signal}`);
  });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i += 1) {
    if (child.exitCode !== null) throw new Error("llama-server stopped while loading");
    if (
      await fetch(`${base}/health`).then(
        (r) => r.ok,
        () => false,
      )
    )
      break;
    if (i > 600) throw new Error("the model took too long to load");
    await new Promise((r) => setTimeout(r, 200));
  }
  return {
    name,
    pid: child.pid,
    stop: () => {
      wanted = false;
      child.kill();
    },
    async chat(body: unknown, onEvent: (json: string) => void) {
      const response = await fetch(`${base}/v1/chat/completions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${key}`,
          // The program closes an idle connection after 5 seconds, and Node may still try to use it.
          connection: "close",
        },
        body: JSON.stringify(body),
      });
      if (!response.ok || !response.body) throw new Error(await response.text());
      let buffer = "";
      for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
        const lines = (buffer + chunk).split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const data = line.startsWith("data:") ? line.slice(5).trim() : "";
          if (data && data !== "[DONE]") onEvent(data);
        }
      }
    },
  };
};
