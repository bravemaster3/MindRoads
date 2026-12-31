import { unzipSync, zipSync } from "fflate";
import { z } from "zod";
import { canonicalJson, hashBytes } from "./canonical.ts";
import { HttpsUrl, Id } from "./primitives.ts";

/**
 * Old exams that go with a roadmap: the questions, their official answers, their pictures, and the
 * lessons that they belong to. This is a file of its own beside the roadmap, because the pictures
 * weigh far more than the lessons, and because the words belong to who wrote the exam and not to the
 * licence of the roadmap. It has no room for what a learner answered.
 */
export const EXAM_LIMITS = {
  /** Bytes of the packed file. */
  packed: 30_000_000,
  unpacked: 60_000_000,
  picture: 1_000_000,
  papers: 200,
  questions: 10_000,
} as const;

const line = z.string().min(1).max(300);
const Picture = z.string().regex(/^[0-9a-f]{64}$/);
export const ExamQuestion = z
  .strictObject({
    /** The place in the paper. */
    at: z.int().min(0).max(5000),
    text: z.string().min(1).max(20_000),
    options: z.array(z.string().min(1).max(3000)).min(2).max(30),
    /** The places of the official answers. */
    right: z.array(z.int().min(0)).min(1).max(30),
    /** The first question of the same case. */
    opens: z.int().min(0).max(5000),
    /** The words speak of a picture. */
    picture: z.boolean(),
    /** By hash. */
    images: z.array(Picture).max(20).optional(),
    area: line.optional(),
    /** The best first. */
    lessons: z.array(Id).max(2).optional(),
    /** Why the official answer may be wrong or old. */
    doubt: line.optional(),
  })
  .refine((q) => q.right.every((x) => x < q.options.length), "an answer is not an option");
export type ExamQuestion = z.infer<typeof ExamQuestion>;
export const ExamPaper = z
  .strictObject({
    id: Id,
    title: line,
    url: HttpsUrl.max(2000).optional(),
    questions: z.array(ExamQuestion).min(1).max(2000),
  })
  .refine(
    (p) => new Set(p.questions.map((q) => q.at)).size === p.questions.length,
    "a place twice",
  );
export type ExamPaper = z.infer<typeof ExamPaper>;
export const Exams = z
  .strictObject({
    format: z.literal("mindroad-exams"),
    formatVersion: z.literal(1),
    roadmap: Id,
    /** Who sorted the questions under the lessons: the name of a model. */
    sortedBy: z.string().max(120).optional(),
    /** Empty when the last one was removed. */
    papers: z.array(ExamPaper).max(EXAM_LIMITS.papers),
  })
  .refine((e) => new Set(e.papers.map((p) => p.id)).size === e.papers.length, "a paper twice")
  .refine(
    (e) => e.papers.reduce((n, p) => n + p.questions.length, 0) <= EXAM_LIMITS.questions,
    "too many questions",
  );
export type Exams = z.infer<typeof Exams>;
/** JPEG files by their hash. */
export type ExamPictures = Map<string, Uint8Array<ArrayBuffer>>;

const LIST = "exams.json";
const PICTURE = /^pictures\/([0-9a-f]{64})\.jpg$/;
const isJpeg = (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
export const pictureName = async (bytes: Uint8Array<ArrayBuffer>) =>
  (await hashBytes(bytes)).slice("sha256:".length);
const usedIn = (exams: Exams) =>
  new Set(exams.papers.flatMap((p) => p.questions.flatMap((q) => q.images ?? [])));

export const writeExams = (given: Exams, pictures: ExamPictures): Uint8Array<ArrayBuffer> => {
  const exams = Exams.parse(given);
  const files: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = {
    [LIST]: new TextEncoder().encode(canonicalJson(exams)),
  };
  for (const name of [...usedIn(exams)].sort()) {
    const bytes = pictures.get(name);
    if (!bytes) throw new Error(`the picture ${name} is missing`);
    // A photo does not become smaller by packing it once more.
    files[`pictures/${name}.jpg`] = [bytes, { level: 0 }];
  }
  const packed = zipSync(files, { level: 9, mtime: new Date(2020, 0, 1) });
  if (packed.length > EXAM_LIMITS.packed) throw new Error("the exams are too large");
  return new Uint8Array(packed);
};

/** Reads an untrusted file. Throws when anything is not as we would write it. */
export const readExams = async (
  packed: Uint8Array,
): Promise<{ exams: Exams; pictures: ExamPictures }> => {
  if (packed.length > EXAM_LIMITS.packed) throw new Error("the exams are too large");
  let total = 0;
  const files = unzipSync(packed, {
    // Sees every name and size before anything is unpacked.
    filter: ({ name, originalSize }) => {
      const picture = PICTURE.test(name);
      total += originalSize;
      if (name !== LIST && !picture) throw new Error("the file holds something unexpected");
      if (total > EXAM_LIMITS.unpacked || (picture && originalSize > EXAM_LIMITS.picture))
        throw new Error("the unpacked content is too large");
      return true;
    },
  });
  const list = files[LIST];
  if (!list) throw new Error(`${LIST} is missing`);
  const exams = Exams.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(list)));
  const used = usedIn(exams);
  const pictures: ExamPictures = new Map();
  for (const [name, bytes] of Object.entries(files)) {
    const hash = PICTURE.exec(name)?.[1];
    if (!hash) continue;
    const own = new Uint8Array(bytes);
    if (!used.has(hash) || !isJpeg(own) || (await pictureName(own)) !== hash)
      throw new Error("a picture is not what its name says");
    pictures.set(hash, own);
  }
  if (pictures.size !== used.size) throw new Error("a picture is missing");
  return { exams, pictures };
};
