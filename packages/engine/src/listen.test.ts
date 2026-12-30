import { describe, expect, it } from "vitest";
import { changeRule, planAgain } from "./improve.ts";
import { heardIn, unheard } from "./listen.ts";
import { newProject, type Project } from "./project.ts";
import { UnusableAnswerError } from "@mindroads/host";
import { runJob, type Services } from "./run.ts";
import { scope, stages } from "./samples.ts";

const PURPOSE = "I need it for work. In each lesson use simple words and start from a story.";
const { risk: _, ...known } = scope;
const project = (purpose: string): Project => ({
  ...newProject(
    "01JABCDEFGHJKMNPQRSTVWXYZ0",
    { topic: "Sensors", level: "starter", depth: "quick", language: "en", purpose },
    "fake",
  ),
  scope: { ...known, subject: "maths_science", care: false },
  withoutSources: true,
});
const services = (say: (text: string) => string[] | null) => {
  const asked: string[] = [];
  const s: Services = {
    fetcher: { fetchPage: () => Promise.reject(new Error("offline")) },
    ask: ({ schema, messages }) => {
      if (!JSON.stringify(schema).includes("everyLesson")) return Promise.resolve(stages);
      const text = messages.at(1)!.content;
      asked.push(text);
      const everyLesson = say(text);
      return everyLesson
        ? Promise.resolve({ everyLesson })
        : Promise.reject(new UnusableAnswerError("cut off"));
    },
  };
  return { s, asked };
};

describe("wishes for every lesson", () => {
  it("come from the first words of the learner, and only in their own words", async () => {
    const { s, asked } = services(() => ["Use simple words", "start from a story", "use videos"]);
    const p = await runJob(project(PURPOSE), { kind: "stages" }, s);
    // Asked once more, because nobody spoke of videos.
    expect(asked).toHaveLength(2);
    expect(p.rules).toEqual(["Use simple words", "start from a story"]);
    expect(p.stages).toHaveLength(stages.stages.length);
  });
  it("are looked for once, so that one taken out does not come back", async () => {
    const { s, asked } = services((x) => (x.includes("story") ? ["start from a story"] : []));
    const first = await runJob(project(PURPOSE), { kind: "stages" }, s);
    const without = { ...changeRule(first, "start from a story", " "), rules: [] };
    const again = planAgain(without, "Less theory and more building please");
    const p = await runJob(again, { kind: "stages" }, s);
    expect(asked).toHaveLength(2);
    expect(asked[1]).toContain("Less theory");
    expect(p.rules).toEqual([]);
  });
  it("never cost the learner the plan", async () => {
    const { s } = services(() => null);
    const p = await runJob(project(PURPOSE), { kind: "stages" }, s);
    expect(p.trouble).toBeNull();
    expect(p.rules).toEqual([]);
    expect(p.stages).not.toBeNull();
    expect(unheard(p)).toEqual([]);
  });
});

it("a text with nothing but links has nothing to say", () => {
  expect(unheard(project("https://a.org/x https://b.org/y"))).toEqual([]);
  expect(unheard(project(PURPOSE))).toEqual([PURPOSE]);
  expect(heardIn("see https://a.org/x now", ["see https://a.org/x now"])).toEqual([]);
});
it("a wish keeps its place when its words change", () => {
  const p = { ...project(PURPOSE), rules: ["a a", "b b", "c c"] };
  expect(changeRule(p, "b b", " x x ").rules).toEqual(["a a", "x x", "c c"]);
  expect(changeRule(p, "b b", "c c").rules).toEqual(["a a", "c c"]);
  expect(changeRule(p, "b b", "").rules).toEqual(["a a", "c c"]);
});
