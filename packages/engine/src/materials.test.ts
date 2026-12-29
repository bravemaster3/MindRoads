import type { PageFetcher } from "@mindroads/host";
import { describe, expect, it } from "vitest";
import {
  acceptRevision,
  askForPlan,
  compareRevision,
  isRevisionReady,
  keepInRevision,
  planBefore,
  wishForAll,
  withoutRevised,
} from "./improve.ts";
import { questionsOf, upcoming } from "./line.ts";
import {
  UnreadableError,
  digested,
  giveMaterials,
  givenForStep,
  wordsInText,
  linksIn,
  listedLinks,
  partsOf,
  pointsOf,
  readLink,
  textMaterial,
} from "./materials.ts";
import { newProject, plannedSteps, readProject, type Project } from "./project.ts";
import { canGoOn, contentOf, nextJob, runJob, type Services } from "./run.ts";
import { drawing, plan, scope, stages, step, nothingWrong, solution } from "./samples.ts";

const COURSE = `Förväntade studieresultat
- analysera elektroniska nät med Ohms och Kirchhoffs lagar,
- förenkla nät med Thevenin och Nortons tvåpoler,
- beräkna effekt i nät,
- dimensionera grundläggande passiva filter,
Betygsskala: underkänd, godkänd, väl godkänd`;
const points = [
  ["analysera elektroniska nät med Ohms och Kirchhoffs lagar", "Analyse circuits with Kirchhoff"],
  ["förenkla nät med Thevenin och Nortons tvåpoler", "Simplify circuits with Thevenin"],
  ["beräkna effekt i nät", "Calculate power"],
  ["dimensionera grundläggande passiva filter", "Design passive filters."],
  // Courses like this often have it, but this one does not say so.
  ["programmera en mikrokontroller i laborationen", "Program a microcontroller"],
].map(([quote, point]) => ({ quote: quote!, point: point! }));
const found = points.slice(0, 4).map((x) => x.point.replace(/\.$/, ""));

const page = (body: string, contentType = "text/html"): PageFetcher => ({
  fetchPage: (url) =>
    url.endsWith("/robots.txt")
      ? Promise.reject(new Error("the page answered with status 404"))
      : Promise.resolve({ url, contentType, body, fetchedAt: "2026-01-01T00:00:00.000Z" }),
});
const start = (): Project => ({
  ...newProject(
    "01JABCDEFGHJKMNPQRSTVWXYZ0",
    { topic: "Sensors", level: "starter", depth: "quick", language: "en" },
    "fake",
    "2026-01-01T00:00:00.000Z",
  ),
  withoutSources: true,
});
/** Recognises a request by its shape, and keeps what it was told. */
const model = (choose: { covers?: (stage: number) => number[]; existing?: number[] } = {}) => {
  const said: { name: string; text: string }[] = [];
  const services: Services = {
    fetcher: page("<p>nothing</p>"),
    connectors: [],
    ask: ({ schema, messages }) => {
      const { properties } = schema as { properties: Record<string, unknown> };
      const has = (key: string) => key in properties;
      const text = messages.map((m) => m.content).join("\n");
      const say = (name: string, value: unknown) => {
        said.push({ name, text });
        return Promise.resolve(value);
      };
      const shape = JSON.stringify(schema);
      if (has("results")) return Promise.resolve(solution);
      if (has("isPlan"))
        return say("digest", {
          isPlan: text.includes("studieresultat") ? "yes" : "no",
          points: text.includes("studieresultat") ? points.slice(0, 3) : [],
          alsoNamed: text.includes("studieresultat") ? points.slice(3) : [],
        });
      if (has("risk"))
        return say("scope", Object.fromEntries(Object.entries(scope).filter(([k]) => has(k))));
      if (has("same")) return Promise.resolve({ topicIsAbout: "a", textIsAbout: "a", same: "yes" });
      if (has("stages"))
        return say("stages", {
          ...(has("outcomes") ? { outcomes: ["Use Thevenin", "Build a filter", "Measure"] } : {}),
          stages: stages.stages.map((x, i) => ({
            ...x,
            // The third point is forgotten.
            ...(shape.includes('"covers"') ? { covers: i === 0 ? [1, 2] : [4] } : {}),
          })),
        });
      if (has("parts")) return Promise.resolve(nothingWrong);
      if (has("steps")) {
        const planned = Number(/first new step has number (\d+)/.exec(text)![1]);
        const stage = Number(/Plan stage (\d+)/.exec(text)![1]) - 1;
        const { steps } = plan(planned);
        const own = shape.includes('"covers"') ? (choose.covers?.(stage) ?? []) : null;
        const value = {
          steps: steps.map((x, i) => ({
            ...x,
            ...(own ? { covers: i === 0 ? own : [] } : {}),
            ...(shape.includes('"existing"')
              ? { existing: choose.existing?.[planned + i - 1] ?? 0 }
              : {}),
          })),
        };
        return say("steps", value);
      }
      if (has("explanation")) return say("step", step);
      const inner = (properties["n1"] as { properties?: object } | undefined)?.properties ?? {};
      const all = (value: object) =>
        Object.fromEntries(Object.keys(properties).map((key) => [key, value]));
      if ("verdict" in inner) return say("check", all({ missing: "", verdict: "supports" }));
      if ("quote" in inner) return say("check", all({ passage: 0, quote: "" }));
      if ("wrong" in inner) return say("check", all({ names: "", wrong: "", code: "" }));
      if ("reasoning" in inner)
        return say("check", all({ reasoning: "Equal ones.", numbers: [1], words: "" }));
      return say("drawing", drawing);
    },
  };
  return { services, said };
};
const finish = async (from: Project, services: Services) => {
  let p = from;
  for (let i = 0; i < 80; i += 1) {
    const job = nextJob(p);
    if (!job) {
      if (p.trouble || p.approved || !p.stages?.every((s) => s.steps)) return p;
      p = { ...p, approved: true };
      continue;
    }
    // Saved and loaded after every job.
    p = readProject(JSON.stringify(await runJob(p, job, services)))!;
  }
  throw new Error("the chain does not end");
};

describe("links", () => {
  it("are found as people type them", () => {
    expect(
      linksIn(
        "follow https://www.umu.se/kurs/5el267/, then (http://a.org/b_(c)). See https://www.umu.se/kurs/5el267/ or www.x.org",
      ),
    ).toEqual(["https://www.umu.se/kurs/5el267/", "http://a.org/b_(c)"]);
    expect(linksIn("https:// nothing here")).toEqual([]);
  });
  it("are read as a list only when hardly anything else is there", () => {
    const list = [1, 2, 3, 4].map((n) => `- 2025-05-2${n} Part ${n}: https://a.org/${n}.pdf`);
    expect(listedLinks(`The papers\n${list.join("\n")}`)[1]).toEqual({
      url: "https://a.org/2.pdf",
      title: "2025-05-22 Part 2",
    });
    expect(listedLinks(list.slice(2).join("\n"))).toEqual([]);
    expect(listedLinks(`${"A page about many things. ".repeat(20)}${list.join("\n")}`)).toEqual([]);
  });
  it("give the text of their page, or say why not", async () => {
    const html = `<html><head><title>Kursplan</title></head><body><main>${COURSE.split("\n")
      .map((x) => `<p>${x}</p>`)
      .join("")}</main></body></html>`;
    const { material: read, offers } = await readLink(page(html), "https://a.org/x");
    expect(offers).toEqual([]);
    expect(read).toMatchObject({ url: "https://a.org/x", title: "Kursplan" });
    expect(read.text).toContain("beräkna effekt i nät");
    const why = (fetcher: PageFetcher) =>
      readLink(fetcher, "https://a.org/x").catch((e: unknown) => (e as UnreadableError).reason);
    const fails = (reason: string): PageFetcher => ({
      fetchPage: () => Promise.reject(new Error(reason)),
    });
    expect(await why(page("<p>Log in</p>"))).toBe("empty");
    expect(await why(fails("cannot read application/pdf"))).toBe("kind");
    expect(await why(fails("the page answered with status 403"))).toBe("refused");
    expect(await why(fails("the page answered with status 404"))).toBe("missing");
  });
});

describe("a text of the learner", () => {
  it("is cut into parts without losing a word", () => {
    const text = Array.from({ length: 900 }, (_, i) => `Line number ${i}`).join("\n");
    const parts = partsOf(text);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.join("").trim()).toBe(text);
    expect(partsOf("x".repeat(9000)).join("").replace(/\n/g, "")).toHaveLength(9000);
  });
  it("only asks for what it really says", () => {
    expect(wordsInText("- beräkna  effekt i nät,", COURSE)).toBe("beräkna effekt i nät");
    expect(wordsInText("programmera en mikrokontroller", COURSE)).toBeNull();
    // One word was copied wrongly. What counts is what the text says.
    const said = "planera hur en mätning ska genomföras och vilka komponenter som behövs för";
    expect(wordsInText(said.replace("behövs", "behövdes"), `${said} projektet`)).toBe(said);
  });
  it("becomes a source when it is a page that teaches", () => {
    const read = {
      ...textMaterial("An article. ".repeat(40)),
      url: "https://a.org/x",
      accessed: "2026-01-01T00:00:00.000Z",
    };
    const p = giveMaterials(start(), [read]);
    expect(giveMaterials(p, [{ ...read, id: "other" }])).toBe(p);
    const done = digested(p, read.id, [{ isPlan: "no", points: [], alsoNamed: [] }]);
    expect(done.materials[0]!.kind).toBe("reading");
    expect(Object.values(done.pages).map((x) => x.source.publisher)).toEqual(["a.org"]);
    // Where a mistake can hurt, a page from anywhere proves nothing.
    const care = { ...p, scope: { ...scope, care: true } as unknown as Project["scope"] };
    expect(digested(care, read.id, [{ isPlan: "no", points: [], alsoNamed: [] }]).pages).toEqual(
      {},
    );
  });
  it("reaches the lesson it was given for, and no other", async () => {
    const { services, said } = model();
    const p = await finish(start(), services);
    const [one, two] = plannedSteps(p);
    const note = textMaterial("My teacher explains this with a water tank. ".repeat(10));
    const given = digested(giveMaterials(p, [note], one!.id), note.id, []);
    expect(givenForStep(given, one!).notes).toHaveLength(1);
    expect(givenForStep(given, two!).notes).toHaveLength(0);
    expect(said.some((x) => x.name === "digest")).toBe(false);
  });
});

describe("a course plan", () => {
  it("is read first, and every point finds a stage", async () => {
    const { services, said } = model({ covers: (at) => (at === 0 ? [1, 2, 3] : [4]) });
    const p = await finish(giveMaterials(start(), [textMaterial(COURSE)]), services);
    expect(said[0]!.name).toBe("digest");
    expect(pointsOf(p)).toEqual(found);
    // Nobody took the third point, so it went to a neighbour.
    expect(p.stages!.flatMap((s) => s.covers ?? []).sort()).toEqual([...found].sort());
    expect(plannedSteps(p).flatMap((s) => s.covers ?? [])).toEqual(found);
    const lessons = said.filter((x) => x.name === "step");
    expect(lessons[0]!.text).toContain(
      '- Simplify circuits with Thevenin (in the plan: "förenkla nät med Thevenin',
    );
    expect(lessons.at(-1)!.text).not.toContain("Thevenin");
    // It stays on this computer.
    expect(JSON.stringify(await contentOf(p, "test"))).not.toContain("Kirchhoff");
  });
  it("says which points have no step, when the model forgets them for good", async () => {
    const { services, said } = model({ covers: () => [] });
    const p = await finish(giveMaterials(start(), [textMaterial(COURSE)]), services);
    expect(
      compareRevision({ ...p, revision: { wish: "", outcomes: [], stages: p.stages } }).missing,
    ).toEqual(found);
    expect(said.some((x) => x.text.includes("covers misses the points 1, 2, 3"))).toBe(true);
  });
  it("tells every lesson of an older plan about it", async () => {
    const before = await finish(start(), model().services);
    const { services, said } = model();
    await finish(wishForAll(giveMaterials(before, [textMaterial(COURSE)]), "Follow it"), services);
    const lessons = said.filter((x) => x.name === "step");
    expect(lessons).toHaveLength(4);
    expect(lessons.every((x) => x.text.includes("- Calculate power"))).toBe(true);
  });
});

describe("planning a written roadmap again", () => {
  const revise = async (existing: number[]) => {
    const before = await finish(start(), model().services);
    const { services, said } = model({ covers: (at) => (at === 0 ? [1, 2, 3] : [4]), existing });
    const asked = askForPlan(giveMaterials(before, [textMaterial(COURSE)]), "Follow my course");
    return { before, asked, said, services, ready: await finish(asked, services) };
  };
  it("changes nothing before the learner says yes", async () => {
    const { before, asked, ready } = await revise([2]);
    expect(upcoming([asked], { running: null, ahead: null, job: null }).map((x) => x.kind)).toEqual(
      ["read", "replan"],
    );
    expect(isRevisionReady(ready)).toBe(true);
    expect(ready.stages).toEqual(before.stages);
    expect(ready.written).toEqual(before.written);
    expect(canGoOn(ready)).toBe(false);
    expect(questionsOf(ready).map((q) => q.kind)).toEqual(["replan"]);
    // The others wait too, because they may be gone tomorrow.
    expect(canGoOn(wishForAll(ready, "Shorter"))).toBe(false);
  });
  it("keeps the lessons that fit, writes the others, and can go back", async () => {
    const { before, ready, services } = await revise([2, 2, 1, 0]);
    const old = plannedSteps(before);
    const next = ready.revision!.stages!.flatMap((s) => s.steps!);
    const { fate, gone, missing } = compareRevision(ready);
    // The same lesson is not used twice.
    expect(next.map(fate)).toEqual(["again", "new", "again", "new"]);
    expect(next[0]!.id).toBe(old[1]!.id);
    expect(next[0]!.title).toBe(old[1]!.title);
    expect(next.slice(1).every((s) => s.needs.every((id) => next.some((x) => x.id === id)))).toBe(
      true,
    );
    expect(gone.map((s) => s.id)).toEqual([old[2]!.id, old[3]!.id]);
    expect(missing).toEqual([]);

    const yes = acceptRevision(ready);
    expect(yes.rules).toEqual(["Follow my course"]);
    const done = await finish(yes, services);
    expect(Object.keys(done.earlier).sort()).toEqual([old[0]!.id, old[1]!.id].sort());
    const content = await contentOf(done, "test");
    expect(content!.roadmap.outcomes).toContain("Use Thevenin");
    expect(Object.keys(content!.steps).sort()).toEqual(next.map((s) => s.id).sort());

    const back = await contentOf(planBefore(done), "test");
    expect(Object.keys(back!.steps).sort()).toEqual(old.map((s) => s.id).sort());
    expect(back!.roadmap.outcomes).toEqual(scope.outcomes);
  });
  it("keeps a lesson that the model left out, when the learner wants it", async () => {
    const { before, ready } = await revise([]);
    const id = plannedSteps(before)[3]!.id;
    const kept = keepInRevision(ready, id);
    const { gone, fate } = compareRevision(kept);
    expect(gone).toHaveLength(3);
    const all = kept.revision!.stages!.flatMap((s) => s.steps!);
    const lesson = all.find((s) => s.id === id)!;
    expect(fate(lesson)).toBe("stays");
    expect(lesson.needs).toEqual([]);
    expect(await contentOf(acceptRevision(kept), "test")).not.toBeNull();
    expect(keepInRevision(kept, id)).toBe(kept);
  });
  it("lets the learner take a step out, and see what is then missing", async () => {
    const { ready } = await revise([]);
    const first = ready.revision!.stages![0]!.steps![0]!;
    expect(compareRevision(withoutRevised(ready, first.id)).missing).toEqual(found.slice(0, 3));
  });
  it("leaves the roadmap alone when the model fails, and goes on with what waited", async () => {
    const before = await finish(start(), model().services);
    const { services } = model();
    const broken: Services = { ...services, ask: () => Promise.resolve({}) };
    const asked = askForPlan(wishForAll(before, "Shorter"), "Follow my course");
    const failed = await runJob(asked, nextJob(asked)!, broken);
    expect(failed.revision!.failed).toBeTruthy();
    expect(failed.stages).toEqual(before.stages);
    expect(nextJob(failed)).toMatchObject({ kind: "improve" });
  });
});
