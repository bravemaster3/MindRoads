import { randomBytes } from "node:crypto";
import { readRoadmapFile, type Content } from "@mindroads/format";
import type { Database } from "./db.ts";
import { dropExams } from "./exams.ts";
import type { Card } from "./sharing.ts";

/**
 * Roadmaps that somebody keeps online for themselves. Only they see them, until they open the link:
 * then whoever has the address can read, and nobody else learns that it exists. Making one public
 * is another step, on the page for sharing.
 */
export const MOST_KEPT = 60;
/** 128 random bits. Nobody guesses it, and it says nothing about the roadmap or the person. */
const newKey = () => randomBytes(16).toString("hex");

export interface KeptCard extends Omit<Card, "category" | "keeper" | "version"> {
  key: string;
  open: boolean;
  /** This person shared it with everybody too. */
  shared: boolean;
}

/** Keeps a roadmap, or puts a newer one in its place. Throws RoadmapFileError. Null: too many. */
export const keep = async (
  db: Database,
  profile: string,
  file: Uint8Array,
): Promise<string | null> => {
  const { roadmap, steps } = (await readRoadmapFile(file)).content;
  const { rows } = await db.query<{ key: string }>(
    `insert into kept (key, profile_id, roadmap_id, file, title, summary, language, level, hours, steps)
     select $1, $2, $3, $4, $5, $6, $7, $8, $9, $10
     where (select count(*) from kept where profile_id = $2 and roadmap_id <> $3) < $11
     on conflict (profile_id, roadmap_id) do update set file = excluded.file,
       title = excluded.title, summary = excluded.summary, language = excluded.language,
       level = excluded.level, hours = excluded.hours, steps = excluded.steps, updated_at = now()
     returning key`,
    [
      newKey(),
      profile,
      roadmap.id,
      Buffer.from(file),
      roadmap.title,
      roadmap.summary,
      roadmap.language,
      roadmap.level,
      roadmap.estimatedHours,
      Object.keys(steps).length,
      MOST_KEPT,
    ],
  );
  return rows[0]?.key ?? null;
};

export const keptOf = async (db: Database, profile: string): Promise<KeptCard[]> => {
  const { rows } = await db.query<Omit<KeptCard, "updated"> & { updated: Date }>(
    `select k.key, k.roadmap_id as id, k.title, k.summary, k.language, k.level, k.hours, k.steps,
       k.open, k.updated_at as updated, exists (select 1 from roadmaps r where r.id = k.roadmap_id
         and r.keeper_id = k.profile_id
         and r.withdrawn_at is null and r.removed_at is null) as shared
     from kept k where k.profile_id = $1 order by k.updated_at desc`,
    [profile],
  );
  return rows.map((r) => ({ ...r, updated: r.updated.toISOString() }));
};

export interface Kept {
  content: Content;
  /** Never shown: it only finds what belongs to this roadmap. */
  owner: string;
  file: Uint8Array;
  /** The one who asks keeps it. */
  mine: boolean;
  open: boolean;
}
/** Nothing for everybody else while the link is closed, as if it did not exist. */
export const readKept = async (
  db: Database,
  key: string,
  viewer: string | null,
): Promise<Kept | null> => {
  const { rows } = await db.query<{ file: Buffer; owner: string; open: boolean }>(
    `select file, profile_id as owner, open from kept
     where key = $1 and (open or profile_id = $2)`,
    [key, viewer],
  );
  const row = rows[0];
  if (!row) return null;
  const file = new Uint8Array(row.file);
  return {
    content: (await readRoadmapFile(file)).content,
    owner: row.owner,
    file,
    mine: row.owner === viewer,
    open: row.open,
  };
};

/** A closed link gets a new address, so that the old one never works again. */
export const openLink = async (
  db: Database,
  profile: string,
  key: string,
  open: boolean,
): Promise<string | null> => {
  const { rows } = await db.query<{ key: string }>(
    "update kept set open = $3, key = $4 where key = $1 and profile_id = $2 returning key",
    [key, profile, open, open ? key : newKey()],
  );
  return rows[0]?.key ?? null;
};
export const dropKept = async (db: Database, profile: string, key: string) => {
  const { rows } = await db.query<{ roadmap: string }>(
    "delete from kept where key = $1 and profile_id = $2 returning roadmap_id as roadmap",
    [key, profile],
  );
  if (rows[0]) await dropExams(db, profile, rows[0].roadmap);
};
