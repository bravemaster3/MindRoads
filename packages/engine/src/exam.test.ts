import type { PageFetcher } from "@mindroads/host";
import { describe, expect, it } from "vitest";
import {
  askedIn,
  divided,
  evened,
  examParts,
  grouped,
  isGathered,
  questionsFor,
  pointOf,
  questionsIn,
  sharesOf,
  timesAsked,
} from "./exam.ts";
import { planAgain } from "./improve.ts";
import { upcoming } from "./line.ts";
import {
  giveMaterials,
  givenForPlan,
  pointsOf,
  readFile,
  readLink,
  textMaterial,
} from "./materials.ts";
import { newProject, type PlannedStep, type Project } from "./project.ts";
import { nextJob, runJob, type Services } from "./run.ts";

const question = (n: number, about: string) =>
  `${n} A patient comes with a problem of the ${about}.\nWhich treatment is best?\n5 mg of something\n✔ rest and water\nsurgery`;
const PAPER = Array.from({ length: 24 }, (_, i) =>
  question(i + 1, i < 16 ? "heart" : i < 23 ? "lung" : "skin"),
).join("\n");
const project = (text = PAPER): Project =>
  giveMaterials(
    newProject(
      "01JABCDEFGHJKMNPQRSTVWXYZ0",
      { topic: "Medicine", level: "advanced", depth: "quick", language: "en" },
      "fake",
      "2026-01-01T00:00:00.000Z",
    ),
    [textMaterial(text)],
  );
/** Says what each question is about from its own words, and forgets some when it makes groups. */
const services = (): Services => ({
  fetcher: { fetchPage: () => Promise.reject(new Error("offline")) },
  connectors: [],
  ask: ({ schema, messages }) => {
    const { properties } = schema as { properties: Record<string, unknown> };
    const text = messages.map((m) => m.content).join("\n");
    if ("isPlan" in properties)
      return Promise.resolve({ isPlan: "exam", points: [], alsoNamed: [] });
    if ("lessonOf" in properties) {
      const { properties: numbers } = properties["lessonOf"] as { properties: object };
      return Promise.resolve({
        titles: ["First help", "Later care"],
        // A model that puts nearly everything into the first lesson.
        lessonOf: Object.fromEntries(Object.keys(numbers).map((n) => [n, n === "n1" ? 2 : 1])),
      });
    }
    return Promise.resolve(
      Object.fromEntries(
        Object.keys(properties).map((key) => {
          const asked = text.split(`number="${key}">`)[1]!.split("</question>")[0]!;
          const about = /of the (\w+)/.exec(asked)![1]!;
          return [key, { tests: `treatment of the ${about} ${key}`, area: about }];
        }),
      ),
    );
  },
});
const readAll = async (start: Project) => {
  let p = start;
  const kinds: string[] = [];
  for (let i = 0; i < 30; i += 1) {
    const job = nextJob(p);
    if (job?.kind !== "digest" && job?.kind !== "gather") return { p, kinds };
    kinds.push(job.kind);
    p = await runJob(p, job, services());
  }
  throw new Error("the chain does not end");
};

describe("the paper of an exam", () => {
  it("is cut at its questions, not at numbers among the answers", () => {
    const all = questionsIn(PAPER);
    expect(all).toHaveLength(24);
    expect(all[4]).toBe(question(5, "heart"));
    expect(questionsIn("Question 1\nWhy?\nQuestion 2\nHow?\nQuestion 3\nWho?")).toHaveLength(3);
    // One that begins with a small letter does not hide those after it, and no answer begins one.
    const odd = "eGFR is found from a value in the blood.\nWhat else?\n6 mg of something else\nage";
    const lines = PAPER.replace(question(5, "heart"), `5 ${odd}`);
    expect(questionsIn(lines)).toHaveLength(24);
    expect(questionsIn(lines)[4]).toBe(`5 ${odd}`);
    // Numbers alone in their line, and the number of a page.
    const bare = [1, 2, 3, 4]
      .map((n) => `${n}\nWhich design did the study use?\ncohort`)
      .join("\n");
    expect(questionsIn(bare)).toHaveLength(4);
    expect(
      questionsIn(PAPER.replace("\nsurgery\n6 ", "\n6\nSurgery of the whole heart\n6 ")),
    ).toEqual(expect.arrayContaining([question(6, "heart")]));
    expect(examParts(PAPER).flat()).toEqual(all.map((_, i) => i));
  });
  it("becomes points, and most of them where most questions are", async () => {
    const before = project();
    expect(upcoming([before], { running: null, ahead: null, job: null })[0]?.kind).toBe("read");
    const { p, kinds } = await readAll(before);
    expect(kinds).toEqual(["digest", "digest", "digest", "digest", "gather"]);
    const [paper] = p.materials;
    expect(paper).toMatchObject({ kind: "exam" });
    expect(paper!.read).toBeUndefined();
    expect(paper!.asked).toHaveLength(24);
    const counts = p.exam!.points.map((x) => x.asked.length);
    expect(counts.reduce((a, b) => a + b)).toBe(24);
    const about = (area: string) => pointsOf(p).filter((x) => x.startsWith(area)).length;
    expect(about("heart")).toBe(4);
    // Planned again, the same questions are put together again, and no paper is read twice.
    expect(nextJob(planAgain({ ...p, stages: [] }, "More"))?.kind).toBe("gather");
    expect(about("skin") + about("lung")).toBeGreaterThan(0);
    expect(givenForPlan(p)).toContain(`(${timesAsked(p, pointsOf(p)[0]!)} questions)`);
    expect(isGathered(p)).toBe(true);
    // Another paper changes the picture.
    expect(isGathered(giveMaterials(p, [{ ...textMaterial("x"), kind: "exam" }]))).toBe(false);
    expect(isGathered({ ...p, materials: [] })).toBe(false);
  });
  it("gives a lesson its real questions with their answers", async () => {
    const { p } = await readAll(project());
    const step = (covers: string[], title: string): PlannedStep => ({
      id: "01JABCDEFGHJKMNPQRSTVWXYZ1",
      title,
      goal: "Choose a treatment",
      minutes: 10,
      needs: [],
      topics: [],
      search: "",
      covers,
    });
    const lung = pointsOf(p).find((x) => x.startsWith("lung"))!;
    const own = questionsFor(p, step([lung], "Something else"));
    expect(own).toHaveLength(4);
    expect(own.join(" ")).toContain("✔ rest and water");
    expect(own.every((x) => /lung|skin/.test(x))).toBe(true);
    expect(questionsFor(p, step([], "The skin"))[0]).toContain("skin");
    expect(questionsFor({ ...p, materials: [] }, step([lung], "x"))).toEqual([]);
  });
});

it("one area in other capitals stays one area", () => {
  expect(
    askedIn(
      {
        q1: { tests: "heart failure.", area: "cardiology" },
        q2: { tests: "", area: "x" },
        q3: { tests: "asthma", area: "" },
      },
      ["Cardiology"],
    ),
  ).toEqual([
    { at: 0, area: "Cardiology", tests: "heart failure" },
    { at: 2, area: "Cardiology", tests: "asthma" },
  ]);
});
it("no question is lost or counted twice in groups", () => {
  const entries = [0, 1, 2, 3, 4].map((at) => ({ exam: "a", at, tests: `thing ${at}` }));
  const points = grouped("Heart", entries, [
    { title: "One", questions: [1, 1, 2] },
    { title: "Two", questions: [2, 3] },
  ]);
  expect(points.flatMap((x) => x.asked.map((y) => y.at)).sort()).toEqual([0, 1, 2, 3, 4]);
  expect(points[0]!.text).toMatch(/^Heart, One: thing 0; thing 1/);
});
it("a big group is cut, and its point speaks about all of it", () => {
  const all = Array.from({ length: 50 }, (_, i) => i + 1);
  const cut = evened(
    [
      { title: "Mind", questions: all },
      { title: "None", questions: [] },
    ],
    20,
  );
  expect(cut.map((x) => x.questions.length)).toEqual([17, 17, 16, 0]);
  const entries = all.map((n) => ({
    exam: "a",
    at: n,
    tests: n === 40 || n === 41 ? "asked twice" : `the signs of illness number ${n}`,
  }));
  const { text, asked } = pointOf("Mind", entries);
  expect(asked).toHaveLength(50);
  expect(text.length).toBeLessThanOrEqual(600);
  expect(text).toMatch(/^Mind: asked twice; the signs of illness number 1;/);
  expect(text).toMatch(/number (4[4-9]|50)$/);
});
it("several exams get more points than one", () => {
  const p = project("x");
  const points = (count: number) => {
    const asked = Array.from({ length: count }, (_, at) => ({
      at,
      area: `a${at % 12}`,
      tests: `t${at}`,
    }));
    const request = { ...p.request, depth: "deep" as const };
    return sharesOf({ ...p, request, materials: [{ ...p.materials[0]!, kind: "exam", asked }] })
      .map((x) => x.points)
      .reduce((a, b) => a + b);
  };
  expect(points(180)).toBeLessThanOrEqual(36);
  expect(points(730)).toBe(48);
});
it("a last stage that got everything is divided, and stays for practice", () => {
  const covers = ["Eyes, Cornea: a", "Eyes, Lens: b", "Lungs: c", "Skin: d"];
  const practice = { title: "The exam", goal: "Pass it", covers };
  const first = { title: "Start", goal: "Begin", covers: ["Heart: e"] };
  expect(divided([first, practice], new Set([...covers, "Heart: e"]), 3)).toEqual([
    first,
    { title: "Eyes", goal: "Cornea, Lens", covers: covers.slice(0, 2) },
    { title: "Lungs, Skin", goal: "Lungs, Skin", covers: covers.slice(2) },
    { ...practice, covers: [] },
  ]);
  // The points of a course plan have no areas.
  expect(divided([practice], new Set(), 3)).toEqual([practice]);
});
it("two parts that ask the same are one point", () => {
  const entries = [0, 1].map((at) => ({ exam: "a", at, tests: "the same thing" }));
  const parts = evened([{ title: "One", questions: [1, 2] }], 1);
  expect(grouped("Heart", entries, parts)).toMatchObject([{ asked: [{ at: 0 }, { at: 1 }] }]);
});
it("areas that are hardly asked about share a point", () => {
  const p = project("x");
  const asked = Array.from({ length: 40 }, (_, at) => ({
    at,
    area: at < 34 ? "big" : `small ${at}`,
    tests: `t${at}`,
  }));
  const shares = sharesOf({ ...p, materials: [{ ...p.materials[0]!, kind: "exam", asked }] });
  expect(shares[0]).toMatchObject({ areas: ["big"], points: 6 });
  expect(shares.slice(1).every((x) => x.areas.length > 1)).toBe(true);
  expect(shares.flatMap((x) => x.entries)).toHaveLength(40);
});

describe("files", () => {
  const long = new TextEncoder().encode("Learn about sensors and noise. ".repeat(20));
  const fetcher = (extra: Partial<PageFetcher> = {}): PageFetcher => ({
    fetchPage: (url) =>
      url.endsWith("robots.txt")
        ? Promise.reject(new Error("the page answered with status 404"))
        : url.endsWith("/hidden")
          ? Promise.reject(new Error("cannot read application/pdf"))
          : Promise.resolve({
              url: "https://a.org/sub/page",
              contentType: "text/html",
              body: '<html><body><main><p>2026</p><p><a href="one.pdf">Exam</a> <a href="/two.docx"></a> <a href="javascript:x.pdf">no</a></p></main></body></html>',
              fetchedAt: "2026-01-01T00:00:00.000Z",
            }),
    fetchFile: () => Promise.resolve(long),
    ...extra,
  });
  it("behind a link are offered with their own address", async () => {
    const { offers } = await readLink(fetcher(), "https://a.org/sub/page");
    expect(offers).toEqual([
      { url: "https://a.org/sub/one.pdf", title: "2026: Exam" },
      { url: "https://a.org/two.docx", title: "2026: two.docx" },
    ]);
  });
  it("are read, also when the address does not look like one", async () => {
    const { material } = await readLink(fetcher(), "https://a.org/one.pdf", "2026: Exam");
    expect(material).toMatchObject({ title: "2026: Exam", url: "https://a.org/one.pdf" });
    expect((await readLink(fetcher(), "https://a.org/hidden")).material.title).toBe("hidden");
  });
  it("from the computer keep their name, and say when they have no text", async () => {
    expect(await readFile("plan.txt", long)).toMatchObject({ title: "plan.txt", file: "plan.txt" });
    await expect(readFile("scan.txt", new Uint8Array([65]))).rejects.toMatchObject({
      reason: "scan",
    });
    await expect(readFile("a.exe", new Uint8Array([77, 90, 0]))).rejects.toMatchObject({
      reason: "kind",
    });
  });
});

it("a stage with too many points is sent back, but not for ever", async () => {
  const { p } = await readAll(project());
  const points = Array.from({ length: 10 }, (_, i) => ({ text: `Point ${i}: things`, asked: [] }));
  const ready: Project = {
    ...p,
    withoutSources: true,
    scope: {
      title: "Medicine",
      summary: "All of it",
      subject: "knowledge",
      field: "Medicine",
      care: true,
      outcomes: ["Answer"],
      assumedKnowledge: [],
      queries: [],
    },
    exam: { ...p.exam!, points },
  };
  const plan = async (better: boolean) => {
    let asked = 0;
    const stage = (title: string, covers: number[]) => ({ title, goal: "Do it well", covers });
    const all = points.map((_, i) => i + 1);
    const next = await runJob(ready, nextJob(ready)!, {
      ...services(),
      ask: () => {
        asked += 1;
        return Promise.resolve({
          stages:
            better && asked > 1
              ? [stage("First", all.slice(0, 5)), stage("Second", all.slice(5))]
              : [stage("Everything", all), stage("Nothing", [])],
        });
      },
    });
    return { asked, sizes: next.stages!.map((x) => x.covers!.length) };
  };
  // A point of the exam goes to the lesson that speaks about it, whatever number the model wrote.
  const [first, second] = ["Lung: asthma", "Heart: infarction"] as const;
  const lesson = (title: string, covers: number[]) => ({
    title,
    goal: `Treat ${title.toLowerCase()}`,
    minutes: 10,
    needs: [],
    topics: ["Signs", "Care"].map((label) => ({ label, detail: `${label} of ${title}` })),
    search: title,
    covers,
  });
  const one = (text: string) => ({ text, asked: [{ exam: "x", at: 0 }] });
  const placed = await runJob(
    {
      ...ready,
      exam: { ...p.exam!, points: [one("Other: thing"), one(first), one(second)] },
      stages: [{ id: "s", title: "All", goal: "All", steps: null, covers: [first, second] }],
    },
    { kind: "steps", stage: 0, total: 1 },
    {
      ...services(),
      ask: () => Promise.resolve({ steps: [lesson("Infarction", [1]), lesson("Asthma", [1])] }),
    },
  );
  expect(placed.stages![0]!.steps!.map((x) => x.covers)).toEqual([[second], [first]]);
  expect(await plan(true)).toEqual({ asked: 2, sizes: [5, 5] });
  // Then code divides it by the areas of the exam.
  expect(await plan(false)).toEqual({ asked: 3, sizes: [5, 5, 0] });
});
