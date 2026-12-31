import { readExams, type ExamPaper, type ExamQuestion, type Id } from "@mindroads/format";
import type { PoolClient } from "pg";
import { inTransaction, type Database } from "./db.ts";

/**
 * The old exams of a roadmap. Like the roadmap there are two: the private one of its person, and a
 * copy for everybody, made only when they say so on the page for sharing. A change in the app
 * reaches only the private one.
 */
export interface ExamPlace {
  owner: Id;
  roadmap: string;
  /** The copy for everybody. */
  shared: boolean;
}
export interface PaperLine {
  id: Id;
  title: string;
  url?: string;
  count: number;
}
export interface ExamSet {
  papers: PaperLine[];
  sortedBy: string;
  /** How many questions each lesson has. */
  lessons: Record<Id, number>;
}
export type SeenQuestion = ExamQuestion & { paper: Id };
/** Their pictures are large, and the disk is shared by all. */
export const MOST_EXAMS = 10;

const WHERE = "owner_id = $1 and roadmap_id = $2 and shared = $3";
const at = ({ owner, roadmap, shared }: ExamPlace) => [owner, roadmap, shared];
const drop = async (db: Pick<PoolClient, "query">, place: ExamPlace) => {
  await db.query(`delete from exam_sets where ${WHERE}`, at(place));
};

/** The same question can stand in several papers. Under a lesson it comes once. */
const byLesson = (papers: readonly ExamPaper[]) => {
  const best = new Map<Id, SeenQuestion[]>();
  const also = new Map<Id, SeenQuestion[]>();
  const seen = new Set<string>();
  for (const p of papers)
    for (const q of p.questions) {
      const same = JSON.stringify([q.text, q.options]);
      if (seen.has(same)) continue;
      seen.add(same);
      q.lessons?.forEach((lesson, i) => {
        const list = i === 0 ? best : also;
        list.set(lesson, [...(list.get(lesson) ?? []), { ...q, paper: p.id }]);
      });
    }
  const lessons = new Set([...best.keys(), ...also.keys()]);
  return new Map([...lessons].map((x) => [x, [...(best.get(x) ?? []), ...(also.get(x) ?? [])]]));
};

/** "none" when the roadmap itself is not kept here. Throws when the file is not one. */
export const keepExams = async (
  db: Database,
  owner: Id,
  file: Uint8Array,
): Promise<"kept" | "none" | "too_many"> => {
  const { exams, pictures } = await readExams(file);
  const place = { owner, roadmap: exams.roadmap, shared: false };
  const lessons = byLesson(exams.papers);
  const lines: PaperLine[] = exams.papers.map(({ id, title, url, questions }) => ({
    id,
    title,
    ...(url ? { url } : {}),
    count: questions.length,
  }));
  const parts = [
    ...exams.papers.map((p) => [`paper ${p.id}`, p.questions.map((q) => ({ ...q, paper: p.id }))]),
    ...[...lessons].map(([id, list]) => [`lesson ${id}`, list]),
  ] as [string, SeenQuestion[]][];
  return inTransaction(db, async (client) => {
    await client.query("select 1 from profiles where id = $1 for update", [owner]);
    const { rows } = await client.query<{ here: boolean; others: number }>(
      `select exists (select 1 from kept where profile_id = $1 and roadmap_id = $2) as here,
         (select count(*)::int from exam_sets
          where owner_id = $1 and roadmap_id <> $2 and not shared) as others`,
      [owner, exams.roadmap],
    );
    if (!rows[0]!.here) return "none";
    if (rows[0]!.others >= MOST_EXAMS) return "too_many";
    await drop(client, place);
    if (exams.papers.length === 0) return "kept";
    await client.query(
      `insert into exam_sets (owner_id, roadmap_id, shared, papers, sorted_by, lessons)
       values ($1, $2, $3, $4, $5, $6)`,
      [
        ...at(place),
        JSON.stringify(lines),
        exams.sortedBy ?? "",
        JSON.stringify(Object.fromEntries([...lessons].map(([id, list]) => [id, list.length]))),
      ],
    );
    await client.query(
      `insert into exam_parts (owner_id, roadmap_id, shared, part, questions)
       select $1, $2, $3, x.part, x.questions
       from unnest($4::text[], $5::text[]) as x (part, questions)`,
      [...at(place), parts.map((p) => p[0]), parts.map((p) => JSON.stringify(p[1]))],
    );
    // One at a time, so that the memory never holds all of them twice.
    for (const [name, bytes] of pictures)
      await client.query(
        `insert into exam_pictures (owner_id, roadmap_id, shared, name, bytes)
         values ($1, $2, $3, $4, $5)`,
        [...at(place), name, Buffer.from(bytes)],
      );
    return "kept";
  });
};

/** Makes the copy for everybody the same as the private one, or takes it away. */
export const shareExams = (db: Database, owner: Id, roadmap: string, wanted: boolean) =>
  inTransaction(db, async (client) => {
    await drop(client, { owner, roadmap, shared: true });
    if (!wanted) return;
    for (const [table, columns] of [
      ["exam_sets", "papers, sorted_by, lessons"],
      ["exam_parts", "part, questions"],
      ["exam_pictures", "name, bytes"],
    ])
      await client.query(
        `insert into ${table} (owner_id, roadmap_id, shared, ${columns})
         select owner_id, roadmap_id, true, ${columns} from ${table}
         where ${WHERE}`,
        [owner, roadmap, false],
      );
  });
export const dropExams = (db: Database, owner: Id, roadmap: string) =>
  drop(db, { owner, roadmap, shared: false });

export const examsOf = async (db: Database, place: ExamPlace): Promise<ExamSet | null> => {
  const { rows } = await db.query<ExamSet>(
    `select papers, sorted_by as "sortedBy", lessons from exam_sets where ${WHERE}`,
    at(place),
  );
  return rows[0] ?? null;
};
export const questionsAt = async (
  db: Database,
  place: ExamPlace,
  kind: "paper" | "lesson",
  id: string,
): Promise<SeenQuestion[]> => {
  const { rows } = await db.query<{ questions: string }>(
    `select questions from exam_parts where ${WHERE} and part = $4`,
    [...at(place), `${kind} ${id}`],
  );
  return rows[0] ? (JSON.parse(rows[0].questions) as SeenQuestion[]) : [];
};
export const pictureAt = async (db: Database, place: ExamPlace, name: string) => {
  const { rows } = await db.query<{ bytes: Buffer }>(
    `select bytes from exam_pictures where ${WHERE} and name = $4`,
    [...at(place), name],
  );
  return rows[0] ? new Uint8Array(rows[0].bytes) : null;
};
export const countOf = (set: ExamSet | null) => set?.papers.reduce((n, p) => n + p.count, 0) ?? 0;
