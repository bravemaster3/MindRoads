import { strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import {
  canonicalJson,
  hashOf,
  newId,
  readRoadmapFile,
  RoadmapFileError,
  writeRoadmapFile,
  type Content,
  type FileProblem,
} from "./index.ts";
import { edit, makeContent, makeSource, makeStep, textBlock } from "./testing.ts";

const sample = () => makeContent([[makeStep("a"), makeStep("b")]], [makeSource()]);
const problemOf = (bytes: Uint8Array): Promise<FileProblem | "accepted"> =>
  readRoadmapFile(bytes).then(
    () => "accepted",
    (error: unknown) => {
      expect(error).toBeInstanceOf(RoadmapFileError);
      return (error as RoadmapFileError).problem;
    },
  );
/** Packs objects that may be wrong, with hashes that are right. */
const pack = async (
  content: Content,
  change: {
    step?: (step: Record<string, unknown>) => unknown;
    roadmap?: object;
    manifest?: object;
  },
) => {
  const files: Record<string, Uint8Array> = {};
  const add = async (value: unknown) => {
    const hash = await hashOf(value);
    files[`objects/${hash.slice(7)}.json`] = strToU8(canonicalJson(value));
    return hash;
  };
  const steps: Record<string, string> = {};
  for (const [id, step] of Object.entries(content.steps))
    steps[id] = await add(change.step ? change.step(structuredClone(step)) : step);
  for (const source of Object.values(content.sources)) await add(source);
  const roadmap = await add({ ...content.roadmap, steps, ...change.roadmap });
  files["mindroad.json"] = strToU8(
    JSON.stringify({ format: "mindroad", formatVersion: 1, roadmap, ...change.manifest }),
  );
  return files;
};
const withBlock = async (block: object) =>
  zipSync(
    await pack(await sample(), {
      step: (s) => ({ ...s, blocks: [{ id: newId(), ...block }] }),
    }),
  );
const visual = (spec: object) =>
  withBlock({ type: "visual", caption: "", altText: "x", visual: spec });
const svg = (inner: string) =>
  visual({ type: "illustration", svg: `<svg viewBox="0 0 9 9">${inner}</svg>` });

describe("a .mindroad file", () => {
  it("comes back the same, and the same content gives the same bytes", async () => {
    const content = await sample();
    const version = {
      roadmapId: content.roadmap.id,
      parents: [],
      roadmap: await hashOf(content.roadmap),
      message: "First version",
      author: newId(),
      date: "2026-12-23T10:00:00Z",
    };
    const packed = await writeRoadmapFile(content, version);
    expect(await readRoadmapFile(packed)).toEqual({ content, version });
    expect(await writeRoadmapFile(content, version)).toEqual(packed);
  });
  it("accepts the test helper's own files, so the refusals below mean something", async () =>
    expect(await problemOf(zipSync(await pack(await sample(), {})))).toBe("accepted"));
  it("refuses to write more than 1 MB", async () => {
    let seed = 1;
    const noise = () =>
      Array.from({ length: 180_000 }, () => {
        seed = (seed * 48271) % 2147483647;
        return String.fromCharCode(0x4e00 + (seed % 5000));
      })
        .join("")
        .slice(0, 60_000);
    const steps = Array.from({ length: 12 }, () => makeStep("big", [textBlock(noise())]));
    await expect(writeRoadmapFile(await makeContent([steps]))).rejects.toMatchObject({
      problem: "too_large",
    });
  });
});

describe("malicious and damaged files are refused", () => {
  it("anything that is not a zip", async () => {
    for (const bytes of [new Uint8Array(), strToU8("hello"), new Uint8Array(5000).fill(80)])
      expect(await problemOf(bytes)).toBe("not_a_roadmap_file");
  });
  it.each([
    "../evil.json",
    "objects/../../evil.json",
    "C:\\evil.json",
    "/etc/passwd",
    "run.js",
    "__proto__",
  ])("an entry named %s", async (name) => {
    const files = Object.assign(Object.create(null) as object, await pack(await sample(), {}), {
      [name]: strToU8("{}"),
    });
    expect(["not_a_roadmap_file", "damaged"]).toContain(await problemOf(zipSync(files)));
  });
  it("a zip bomb", async () => {
    const files = await pack(await sample(), {});
    const bomb = zipSync({
      ...files,
      [`objects/${"0".repeat(64)}.json`]: new Uint8Array(50_000_000),
    });
    expect(bomb.length).toBeLessThan(1_000_000);
    expect(await problemOf(bomb)).toBe("too_large");
  });
  it("a zip bomb that lies about its size", async () => {
    const files = await pack(await sample(), {});
    const bomb = zipSync({
      ...files,
      [`objects/${"0".repeat(64)}.json`]: new Uint8Array(50_000_000),
    });
    const view = new DataView(bomb.buffer, bomb.byteOffset, bomb.byteLength);
    let changed = 0;
    for (let i = 0; i < bomb.length - 4; i += 1)
      if (view.getUint32(i, true) === 50_000_000) {
        view.setUint32(i, 10, true);
        changed += 1;
      }
    expect(changed).toBeGreaterThan(0);
    const before = performance.now();
    expect(await problemOf(bomb)).not.toBe("accepted");
    expect(performance.now() - before).toBeLessThan(1000);
  });
  it("an object that does not match its name, is missing, or is extra", async () => {
    const packed = await writeRoadmapFile(await sample());
    const files = unzipSync(packed);
    const name = Object.keys(files).find((n) => n.startsWith("objects/"))!;
    expect(await problemOf(zipSync({ ...files, [name]: strToU8("{}") }))).toBe("damaged");
    const { [name]: _, ...fewer } = files;
    expect(await problemOf(zipSync(fewer))).toBe("damaged");
    const extra = { ...files, [`objects/${"0".repeat(64)}.json`]: strToU8("{}") };
    expect(await problemOf(zipSync(extra))).toBe("damaged");
  });
  it("JSON that is nested very deeply", async () => {
    const files = await pack(await sample(), {});
    files["mindroad.json"] = strToU8("[".repeat(500_000));
    expect(await problemOf(zipSync(files))).toBe("invalid");
  });
  it("a file from a newer app, with its own message", async () =>
    expect(
      await problemOf(zipSync(await pack(await sample(), { manifest: { formatVersion: 2 } }))),
    ).toBe("newer_format"));
  it("steps that require each other in a circle", async () => {
    const content = await sample();
    const [a, b] = Object.keys(content.steps) as [string, string];
    const links = [
      { from: a, to: b, kind: "requires" },
      { from: b, to: a, kind: "requires" },
    ];
    expect(await problemOf(zipSync(await pack(content, { roadmap: { links } })))).toBe("invalid");
  });
  it.each([
    ["a script", { type: "text", body: "<script>alert(1)</script>" }],
    ["an event handler", { type: "text", body: "<img src=x onerror=alert(1)>" }],
    ["a script link", { type: "text", body: "[x](javascript:alert(1))" }],
    ["an unknown field", { type: "text", body: "x", onclick: "alert(1)" }],
    ["an unknown block", { type: "html", body: "x" }],
    ["a missing source", { type: "resource", sourceId: newId(), why: "x" }],
  ])("%s", async (_, block) => expect(await problemOf(await withBlock(block))).toBe("invalid"));
  it.each([
    "<script>alert(1)</script>",
    '<rect onload="alert(1)"/>',
    '<a href="javascript:alert(1)"><text>x</text></a>',
    '<image href="https://example.org/x.png"/>',
    "<foreignObject><body/></foreignObject>",
    '<rect style="background:url(https://example.org)"/>',
    '<rect fill="url(https://example.org/x)"/>',
    '<rect fill="#ff0000"/>',
    "<!-- x --><rect/>",
    "<![CDATA[x]]>",
    "<text>&#60;script&#62;</text>",
    '<use href="#x"/>',
    "<rect>",
  ])("a drawing with %s", async (inner) =>
    expect(await problemOf(await svg(inner))).toBe("invalid"),
  );
  it.each([
    "alert(1)",
    "constructor",
    "x.constructor",
    "this",
    "x=>x",
    "import(1)",
    "x;x",
    "`x`",
    "__proto__",
  ])("a plot of %s", async (formula) =>
    expect(
      await problemOf(
        await visual({
          type: "plot",
          xLabel: "x",
          yLabel: "y",
          x: [0, 1],
          y: [0, 1],
          curves: [{ label: "f", formula }],
          sliders: [],
        }),
      ),
    ).toBe("invalid"),
  );
  it("an image that is something else, or too large", async () => {
    const image = (data: string) =>
      visual({
        type: "image",
        author: "a",
        licence: "b",
        from: { kind: "embedded", format: "webp", data },
      });
    expect(await problemOf(await image(btoa("<svg onload=alert(1)>    ")))).toBe("invalid");
    const webp = (size: number) => btoa(`RIFF1234WEBP${"x".repeat(size)}`);
    expect(await problemOf(await image(webp(3000)))).toBe("accepted");
    expect(await problemOf(await image(webp(60_000)))).toBe("invalid");
  });
  it("more than five images", async () => {
    const data = btoa(`RIFF1234WEBP${"x".repeat(300)}`);
    const blocks = Array.from({ length: 6 }, () => ({
      id: newId(),
      type: "visual" as const,
      caption: "",
      altText: "x",
      visual: {
        type: "image" as const,
        author: "a",
        licence: "b",
        from: { kind: "embedded" as const, format: "webp" as const, data },
      },
    }));
    const content = await sample();
    await expect(
      edit(content, (c) => Object.values(c.steps)[0]!.blocks.push(...blocks)),
    ).rejects.toThrow("embedded images");
  });
});
