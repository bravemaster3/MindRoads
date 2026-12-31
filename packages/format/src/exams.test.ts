import { zipSync } from "fflate";
import { expect, it } from "vitest";
import { newId } from "./primitives.ts";
import { pictureName, readExams, writeExams, type Exams } from "./exams.ts";

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);
const some = async (): Promise<Exams> => ({
  format: "mindroad-exams",
  formatVersion: 1,
  roadmap: newId(),
  papers: [
    {
      id: newId(),
      title: "Spring",
      url: "https://example.org/a.pdf",
      questions: [
        {
          at: 0,
          text: "What rises?",
          options: ["Dough", "Stone"],
          right: [0],
          opens: 0,
          picture: true,
          images: [await pictureName(jpeg)],
          lessons: [newId()],
        },
      ],
    },
  ],
});

it("comes back as it was written, with its pictures", async () => {
  const exams = await some();
  const name = await pictureName(jpeg);
  const back = await readExams(writeExams(exams, new Map([[name, jpeg]])));
  expect(back.exams).toEqual(exams);
  expect([...back.pictures]).toEqual([[name, jpeg]]);
});
it("refuses a picture that is missing, is something else, or that nobody asked for", async () => {
  const exams = await some();
  const list = new TextEncoder().encode(JSON.stringify(exams));
  const name = await pictureName(jpeg);
  const page = new TextEncoder().encode("<script>alert(1)</script>");
  expect(() => writeExams(exams, new Map())).toThrow("missing");
  for (const files of [
    { "exams.json": list },
    { "exams.json": list, [`pictures/${name}.jpg`]: page },
    { "exams.json": list, [`pictures/${name}.jpg`]: jpeg, "more.html": page },
  ])
    await expect(readExams(zipSync(files))).rejects.toThrow();
});
it("has no room for what a learner answered, or for links that are none", async () => {
  const exams = await some();
  const [paper] = exams.papers;
  const pack = (x: unknown) =>
    zipSync({ "exams.json": new TextEncoder().encode(JSON.stringify(x)) });
  await expect(readExams(pack({ ...exams, answers: {} }))).rejects.toThrow();
  await expect(
    readExams(pack({ ...exams, papers: [{ ...paper, url: "javascript:alert(1)" }] })),
  ).rejects.toThrow();
});
