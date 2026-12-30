import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { vector } from "@electric-sql/pglite-pgvector";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

/**
 * A real PostgreSQL inside this process, reached over a socket like the one on the server. For
 * tests and for `pnpm hub`, so that nobody needs Docker to work on the hub. Use one connection only:
 * it mixes up what two of them ask at the same time.
 */
export const smallDatabase = async (folder?: string) => {
  const db = await PGlite.create({
    ...(folder ? { dataDir: folder } : {}),
    extensions: { pg_trgm, vector },
  });
  const server = new PGLiteSocketServer({ db, port: 0, host: "127.0.0.1", maxConnections: 20 });
  let address = "";
  server.addEventListener("listening", (e) => {
    const { host, port } = (e as CustomEvent<{ host: string; port: number }>).detail;
    address = `postgres://postgres:postgres@${host}:${port}/postgres`;
  });
  await server.start();
  return {
    url: address,
    stop: async () => {
      await server.stop();
      await db.close();
    },
  };
};

export const smallFolder = async () => {
  const path = await mkdtemp(join(tmpdir(), "mindroads-hub-"));
  return { path, remove: () => rm(path, { recursive: true, force: true }) };
};
