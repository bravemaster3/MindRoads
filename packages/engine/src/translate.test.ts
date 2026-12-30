import { Step, type Block } from "@mindroads/format";
import { describe, expect, it } from "vitest";
import { convertSnippet } from "./convert.ts";
import type { Services } from "./run.ts";
import {
  missingIn,
  newTranslation,
  nextBatch,
  protect,
  stepInto,
  textsOfStep,
  translateTexts,
  translationProblem,
} from "./translate.ts";

const id = (n: number) => `01JABCDEFGHJKMNPQRSTVWXY${String(n).padStart(2, "0")}`;
const claim = `[[claim:${id(9)}]]`;
const blocks: Block[] = [
  { id: id(1), type: "text", body: `**Heat**\n\nUse \`fan()\` at $x^2$ now. ${claim}` },
  {
    id: id(2),
    type: "visual",
    caption: "The parts",
    altText: "Two parts",
    visual: {
      type: "illustration",
      svg: '<svg viewBox="0 0 9 9"><text x="1" y="1">Heat &amp; air</text><text x="1" y="2">4</text></svg>',
    },
  },
  {
    id: id(3),
    type: "visual",
    caption: "A call",
    altText: "Code",
    visual: { type: "code", language: "python", source: "print('warm air')" },
  },
  {
    id: id(4),
    type: "practice",
    exercise: {
      kind: "choice",
      prompt: "Which one?",
      hints: ["Look up", "Look down"],
      explanation: "It is so.",
      data: { options: ["big", "large"] },
      answer: { correct: [0] },
    },
  },
  {
    id: id(5),
    type: "practice",
    exercise: {
      kind: "short_answer",
      prompt: "The ___ is warm.",
      hints: ["Look up", "Look down"],
      explanation: "It is so.",
      data: { maxWords: 1 },
      answer: { accepted: ["air"] },
    },
  },
];
const step = Step.parse({
  id: id(0),
  title: "Heat",
  goal: "Feel the heat",
  minutes: 5,
  blocks,
  claims: [{ id: id(9), text: "Air gets warm", status: "unsourced", evidence: [] }],
});
const ask =
  (say: (text: string) => string): Services["ask"] =>
  ({ messages }) => {
    const asked = messages.at(-1)!.content;
    const texts = JSON.parse(asked.slice(asked.lastIndexOf("\n{") + 1)) as Record<string, string>;
    return Promise.resolve(
      Object.fromEntries(Object.entries(texts).map(([key, text]) => [key, say(text)])),
    );
  };
const job = { from: "sv", to: "en", about: "Heat", teachesLanguage: false, terms: {} };

describe("a lesson in another language", () => {
  it("translates every text, and nothing that is code", async () => {
    let t = newTranslation(id(0), "sv");
    const wanted = textsOfStep(step);
    expect([...wanted.keys()]).not.toContain("print('warm air')");
    expect([...wanted.keys()]).toContain("Heat & air");
    expect(stepInto(step, t)).toBeNull();
    const { texts, kept } = await translateTexts(
      { ...job, texts: wanted },
      { ask: ask((x) => (x === "large" ? "big X" : `${x} X`)) },
    );
    expect(kept).toEqual([]);
    t = { ...t, texts };
    const now = stepInto(step, t)!;
    expect(Step.safeParse(now).error).toBeUndefined();
    expect(now.title).toBe("Heat X");
    expect(now.blocks[0]).toMatchObject({
      body: `**Heat**\n\nUse \`fan()\` at $x^2$ now. ${claim} X`,
    });
    expect(JSON.stringify(now.blocks[1])).toContain("Heat &amp; air X</text>");
    expect(now.blocks[2]).toMatchObject({ visual: { source: "print('warm air')" } });
    // Two answers became the same word, so this question stays as it was.
    expect(now.blocks[3]).toBe(step.blocks[3]);
    expect(now.blocks[4]).toMatchObject({ exercise: { answer: { accepted: ["air X", "air"] } } });
    // Only what changed is missing afterwards.
    const changed = { ...step, goal: "Feel the cold" };
    expect([...missingIn(t, textsOfStep(changed)).keys()]).toEqual(["Feel the cold"]);
  });
  it("asks again only for what is wrong, and then leaves it in the original", async () => {
    const asked: number[] = [];
    const wrong = ask((x) => (x.includes("{{1}}") ? "utan" : `${x} X`));
    const { texts, kept } = await translateTexts(
      {
        ...job,
        texts: new Map([
          ["Use `fan()` now", 100],
          ["Warm air", 100],
        ]),
      },
      {
        ask: (q) => {
          asked.push(Object.keys((q.schema as { properties: object }).properties).length);
          return wrong(q);
        },
      },
    );
    expect(asked).toEqual([2, 1, 1]);
    expect(texts).toEqual({ "Warm air": "Warm air X" });
    expect(kept).toEqual(["Use `fan()` now"]);
  });
  it("notices what got lost on the way", () => {
    const problem = (a: string, b: string, max = 200) => translationProblem(a, b, max);
    expect(problem("It costs 1,000 now", "Det kostar 1 000 nu")).toBeNull();
    expect(problem("About 3.5 volts", "Ungefär 3,5 volt")).toBeNull();
    expect(problem("About 25 volts", "حوالي ٢٥ فولت")).toBeNull();
    expect(problem("About 25 volts", "Ungefär 52,1 volt")).toContain("numbers");
    expect(problem("The ___ is warm", "Luften är varm")).toContain("gap");
    expect(problem("- One\n- Two", "En och två")).toContain("line");
    expect(problem("Warm air rises to the top", "Warm air rises to the top")).toContain(
      "not translated",
    );
    expect(problem("GeoPandas", "GeoPandas")).toBeNull();
    expect(problem("Warm", "Varmt och skönt", 5)).toContain("too long");
    expect(problem("Warm air", "<b>Varm</b> luft")).toContain("HTML");
    expect(protect("It costs $5 and $10").parts).toEqual([]);
  });
  it("cuts the work into small pieces", () => {
    const many = new Map(Array.from({ length: 40 }, (_, i) => [`${i} ${"word ".repeat(60)}`, 999]));
    expect(nextBatch(many).size).toBe(5);
    expect(nextBatch(new Map([["x".repeat(5000), 9999]])).size).toBe(1);
  });
});

describe("a snippet in another programming language", () => {
  const snippet = { language: "python", source: "print(1)" };
  const wish = {
    snippet,
    from: "Python",
    to: "R",
    toKey: "r",
    shows: "A number",
    about: "Numbers",
    language: "en",
  };
  const services = (draft: object, second = { names: "", wrong: "", code: "" }): Services => ({
    fetcher: { fetchPage: () => Promise.reject(new Error("no network here")) },
    ask: ({ schema }) =>
      Promise.resolve(JSON.stringify(schema).includes('"fits"') ? draft : { n1: second }),
  });
  it("is looked at twice", async () => {
    const draft = { fits: "yes", code: "```r\nprnt(1)\n```", note: "No import." };
    const mended = { names: "", wrong: "prnt does not exist", code: "print(1L)" };
    expect((await convertSnippet(wish, services(draft)))!.source).toBe("prnt(1)");
    expect((await convertSnippet(wish, services(draft, mended)))!.source).toBe("print(1L)");
  });
  it("says why when the language cannot do it, and gives up on a copy", async () => {
    const no = { fits: "no", code: "", note: "R has no pages." };
    expect(await convertSnippet(wish, services(no))).toMatchObject({ source: "", note: no.note });
    const copy = { fits: "yes", code: "print(1)", note: "" };
    expect(await convertSnippet(wish, services(copy))).toBeNull();
  });
});
