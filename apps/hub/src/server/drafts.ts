import { randomUUID } from "node:crypto";
import { readRoadmapFile, type Content } from "@mindroads/format";
import type { Database } from "./db.ts";

/**
 * What the Share button of the app hands over. It belongs to nobody and is public to nobody: only
 * who has the address can see it. The person then signs in here in the browser and decides, so the
 * app never needs a key to an account.
 */
const MINUTES = 60;
const MOST = 300;
export const keepDraft = async (db: Database, file: Uint8Array): Promise<string | null> => {
  await db.query(`delete from drafts where created_at < now() - interval '${MINUTES} minutes'`);
  const id = randomUUID();
  const { rowCount } = await db.query(
    "insert into drafts (id, file) select $1, $2 where (select count(*) from drafts) < $3",
    [id, Buffer.from(file), MOST],
  );
  return rowCount === 1 ? id : null;
};
export const readDraft = async (db: Database, id: string): Promise<Content | null> => {
  const { rows } = await db.query<{ file: Buffer }>(
    `select file from drafts where id = $1 and created_at > now() - interval '${MINUTES} minutes'`,
    [id],
  );
  return rows[0] ? (await readRoadmapFile(new Uint8Array(rows[0].file))).content : null;
};
export const dropDraft = (db: Database, id: string) =>
  db.query("delete from drafts where id = $1", [id]);
