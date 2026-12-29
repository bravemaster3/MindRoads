import { newId } from "@mindroads/format";
import { describe, expect, it } from "vitest";
import { lessonsFor, paperOf, paperQuestions } from "./paper.ts";
import type { Project } from "./project.ts";

const official = `1 En 62-årig man söker vård på grund av stickningar i fötterna sedan cirka sex månader.
Vad är den mest sannolika orsaken?
2
alkohol
✔ diabetes
stenos
2 En 62-årig man söker vård på grund av stickningar i fötterna sedan cirka sex månader.
Det beror på diabetes. Efter tre månader har han ont. Vad ger du honom?
ett läkemedel som han tar varje kväll före sänggåendet och som sedan ökas långsamt under några
veckor
✔ gabapentin
ibuprofen
3 Vilken fråga är viktigast att ställa?
Hur sover du?
✔ Har du tankar på döden?
Hur gammal är du?
4 Bilderna nedan visar tre fettsyror. Vilken är en omega-3-fettsyra?
A
✔ B
C
5 Efter hur många timmar är det mesta borta?
3
✔ 12
15`;

describe("reading an old exam", () => {
  const all = paperQuestions(official);
  it("keeps the words, the options and the official answer", () => {
    expect(all.map((q) => q.options)).toEqual([
      ["alkohol", "diabetes", "stenos"],
      [
        "ett läkemedel som han tar varje kväll före sänggåendet och som sedan ökas långsamt under några veckor",
        "gabapentin",
        "ibuprofen",
      ],
      ["Hur sover du?", "Har du tankar på döden?", "Hur gammal är du?"],
      ["A", "B", "C"],
      ["3", "12", "15"],
    ]);
    expect(all.map((q) => q.right)).toEqual([[1], [1], [1], [1], [1]]);
    expect(all[0]!.text).toMatch(/^En 62-årig[^]*orsaken\?$/);
  });
  it("knows which questions tell one story, and which need a picture", () => {
    expect(all.map((q) => q.opens)).toEqual([0, 0, 2, 3, 4]);
    expect(all.map((q) => q.picture)).toEqual([false, false, false, true, false]);
  });
  it("joins the lines of options that begin with a capital", () => {
    const text = [1, 2, 3, 4]
      .map(
        (n) =>
          `${n} Vad är syftet med studie nummer ${n}?\nUndersöka hur ofta människor röker${n === 4 ? " varje dag och\nvarför de gör det" : ""}\n✔ Utforska hur det är att sluta röka helt och hållet\nMäta lungorna`,
      )
      .join("\n");
    expect(paperQuestions(text)[3]!.options).toEqual([
      "Undersöka hur ofta människor röker varje dag och varför de gör det",
      "Utforska hur det är att sluta röka helt och hållet",
      "Mäta lungorna",
    ]);
  });
  it("reads letters, with the answer below the question or in a list at the end", () => {
    const question = (n: number, more = "") =>
      `${n}. What does divider number ${n} do to the voltage?\nA) It lowers\nit\nB) It raises it\nC) Nothing${more}`;
    const below = paperQuestions([1, 2, 3].map((n) => question(n, "\nAnswer: B")).join("\n"));
    expect(below.map((q) => q.right)).toEqual([[1], [1], [1]]);
    expect(below[0]!.options).toEqual(["It lowers it", "It raises it", "Nothing"]);
    const list = paperQuestions(
      `${[1, 2, 3].map((n) => question(n)).join("\n")}\nAnswers\n1. C\n2. A\n3. B`,
    );
    expect(list.map((q) => q.right)).toEqual([[2], [0], [1]]);
    expect(list[2]!.options[2]).toBe("Nothing");
  });
  it("leaves out what has no known answer, and says how many there were", () => {
    const text = [1, 2, 3].map((n) => `${n} Explain how divider number ${n} works.`).join("\n");
    const paper = paperOf({ id: newId(), title: "Essay", text, kind: "exam" });
    expect(paper).toMatchObject({ questions: [], total: 3 });
  });
});

it("finds the lesson that teaches a question", () => {
  const [exam, step] = [newId(), newId()];
  const project = {
    stages: [{ steps: [{ id: step, covers: ["Dividers: ratio"] }] }],
    exam: { of: exam, points: [{ text: "Dividers: ratio", asked: [{ exam, at: 4 }] }] },
  } as unknown as Project;
  expect([...lessonsFor(project)]).toEqual([[`${exam} 4`, step]]);
});
