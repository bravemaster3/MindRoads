import { unzipSync, zipSync } from "fflate";
import { z } from "zod";
import { canonicalJson, hashBytes, hashOf } from "./canonical.ts";
import { Hash } from "./primitives.ts";
import { LIMITS, Roadmap, Version, contentProblems, type Content } from "./roadmap.ts";
import { Source, Step } from "./step.ts";

/**
 * A .mindroad file is a zip with mindroad.json, which names the roadmap object, and one file per
 * object named by its hash. A file from outside is untrusted: it is refused as a whole at the
 * first thing that is not exactly as we would write it.
 */
const MANIFEST = "mindroad.json";
const OBJECT = /^objects\/([0-9a-f]{64})\.json$/;
const Manifest = z.strictObject({
  format: z.literal("mindroad"),
  formatVersion: z.literal(1),
  roadmap: Hash,
  version: Version.optional(),
});

export type FileProblem =
  "too_large" | "not_a_roadmap_file" | "newer_format" | "damaged" | "invalid";
export class RoadmapFileError extends Error {
  readonly problem: FileProblem;
  constructor(problem: FileProblem, detail: string) {
    super(detail);
    this.name = "RoadmapFileError";
    this.problem = problem;
  }
}

const pathOf = (hash: Hash) => `objects/${hash.slice("sha256:".length)}.json`;

export const writeRoadmapFile = async (
  content: Content,
  version?: Version,
): Promise<Uint8Array<ArrayBuffer>> => {
  const roadmap = Roadmap.parse(content.roadmap);
  const problems = await contentProblems(content);
  if (problems.length) throw new RoadmapFileError("invalid", problems.join("; "));
  const hash = await hashOf(roadmap);
  if (version && version.roadmap !== hash)
    throw new RoadmapFileError("invalid", "the version describes another roadmap");
  const encode = (value: unknown) => new TextEncoder().encode(canonicalJson(value));
  const files: Record<string, Uint8Array> = {
    [MANIFEST]: encode({ format: "mindroad", formatVersion: 1, roadmap: hash, version }),
    [pathOf(hash)]: encode(roadmap),
  };
  for (const [id, step] of Object.entries(content.steps))
    files[pathOf(roadmap.steps[id]!)] = encode(step);
  for (const [id, source] of Object.entries(content.sources))
    files[pathOf(roadmap.sources[id]!)] = encode(source);
  // A fixed date, so the same roadmap always gives the same file.
  const packed = zipSync(files, { level: 9, mtime: new Date(2020, 0, 1) });
  if (packed.length > LIMITS.packed)
    throw new RoadmapFileError("too_large", `the file has ${packed.length} bytes`);
  return new Uint8Array(packed);
};

const unpack = (packed: Uint8Array): Map<string, Uint8Array> => {
  let total = 0;
  const seen = new Set<string>();
  // The filter sees every name and size before anything is unpacked.
  const files = unzipSync(packed, {
    filter: ({ name, originalSize }) => {
      if (name !== MANIFEST && !OBJECT.test(name))
        throw new RoadmapFileError("not_a_roadmap_file", "the file holds something unexpected");
      if (seen.has(name)) throw new RoadmapFileError("damaged", `${name} occurs twice`);
      seen.add(name);
      total += originalSize;
      if (total > LIMITS.unpacked)
        throw new RoadmapFileError("too_large", "the unpacked content is too large");
      return true;
    },
  });
  return new Map(Object.entries(files));
};

const parseJson = (bytes: Uint8Array): unknown =>
  JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes));

const read = async (packed: Uint8Array): Promise<{ content: Content; version?: Version }> => {
  if (packed.length > LIMITS.packed)
    throw new RoadmapFileError("too_large", `the file has ${packed.length} bytes`);
  let files: Map<string, Uint8Array>;
  try {
    files = unpack(packed);
  } catch (error) {
    if (error instanceof RoadmapFileError) throw error;
    throw new RoadmapFileError("not_a_roadmap_file", String(error));
  }
  const start = files.get(MANIFEST);
  if (!start) throw new RoadmapFileError("not_a_roadmap_file", `${MANIFEST} is missing`);
  const raw = parseJson(start);
  const newer = z.looseObject({ format: z.literal("mindroad"), formatVersion: z.int().min(2) });
  if (newer.safeParse(raw).success)
    throw new RoadmapFileError("newer_format", "the file needs a newer version of the app");
  const manifest = Manifest.parse(raw);
  files.delete(MANIFEST);

  const used = new Set<string>();
  const object = async <T>(hash: Hash, schema: z.ZodType<T>): Promise<T> => {
    const path = pathOf(hash);
    const bytes = files.get(path);
    if (!bytes) throw new RoadmapFileError("damaged", `${path} is missing`);
    if ((await hashBytes(new Uint8Array(bytes))) !== hash)
      throw new RoadmapFileError("damaged", `${path} does not match its name`);
    used.add(path);
    const value = parseJson(bytes);
    // Also catches repeated keys, which JSON.parse silently accepts.
    if (canonicalJson(value) !== new TextDecoder().decode(bytes))
      throw new RoadmapFileError("damaged", `${path} is not canonical JSON`);
    return schema.parse(value);
  };
  const all = async <T>(hashes: Record<string, Hash>, schema: z.ZodType<T>) =>
    Object.fromEntries(
      await Promise.all(
        Object.entries(hashes).map(async ([id, h]) => [id, await object(h, schema)] as const),
      ),
    );
  const roadmap = await object(manifest.roadmap, Roadmap);
  const content: Content = {
    roadmap,
    steps: await all(roadmap.steps, Step),
    sources: await all(roadmap.sources, Source),
  };
  if (used.size !== files.size)
    throw new RoadmapFileError("damaged", "the file holds objects that nothing refers to");
  const problems = await contentProblems(content);
  if (problems.length) throw new RoadmapFileError("invalid", problems.join("; "));
  const { version } = manifest;
  if (version && (version.roadmap !== manifest.roadmap || version.roadmapId !== roadmap.id))
    throw new RoadmapFileError("damaged", "the version describes another roadmap");
  return version ? { content, version } : { content };
};

/** Reads an untrusted file. Throws only RoadmapFileError. */
export const readRoadmapFile = async (
  packed: Uint8Array,
): Promise<{ content: Content; version?: Version }> => {
  try {
    return await read(packed);
  } catch (error) {
    if (error instanceof RoadmapFileError) throw error;
    throw new RoadmapFileError("invalid", error instanceof Error ? error.message : String(error));
  }
};
