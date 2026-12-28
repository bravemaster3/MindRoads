import { expect, it } from "vitest";
import { newProject, readProject } from "./project.ts";
import { mendCode } from "./python.ts";

const python = (source: string) => mendCode("python", source);

it("writes a line break inside a short string as Python wants it", () => {
  expect(python("print(f'Point: {p}\nLine: {line}\nPolygon: {poly}')\nx = 1")).toBe(
    "print(f'Point: {p}\\nLine: {line}\\nPolygon: {poly}')\nx = 1",
  );
  expect(python('print("a\nb")')).toBe('print("a\\nb")');
});

it("keeps an apostrophe inside the string", () => {
  expect(python("print(f'Nombre d'éléments: {tree.size}')")).toBe(
    "print(f'Nombre d\\'éléments: {tree.size}')",
  );
  expect(python("print('l'aire d'un lac')\nprint('ok')")).toBe(
    "print('l\\'aire d\\'un lac')\nprint('ok')",
  );
});

it.each([
  "x = 'a'if y else 'b'",
  "# it's fine\nprint('a')",
  '"""a\n\'b\nc"""\nprint(1)',
  "print(f'{d['name']} is {d[\"age\"]}')",
  "print('It\\'s')\nprint(\"it's\")",
  "s = 'one \\\ntwo'",
  "r'\\d+'",
  "",
])("leaves good code alone: %s", (source) => expect(python(source)).toBe(source));

it.each(["print('open\nx = 1", "print('open\nprint('b')", "p = r'a\nb'"])(
  "does not guess when it cannot be mended: %s",
  (source) => expect(python(source)).toBe(source),
);

it("does not touch other languages", () =>
  expect(mendCode("sql", "SELECT 'a\nb'")).toBe("SELECT 'a\nb'"));

it("mends lessons that were saved before", () => {
  const id = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
  const request = { topic: "Maps", level: "starter", depth: "quick", language: "en" } as const;
  const step = {
    id,
    title: "T",
    goal: "G",
    minutes: 5,
    claims: [],
    blocks: [
      {
        id,
        type: "visual" as const,
        visual: { type: "code" as const, language: "python", source: "print('a\nb')" },
        caption: "",
        altText: "c",
      },
    ],
  };
  const saved = {
    ...newProject(id, request, "m"),
    written: { [id]: { step, drawing: null, judged: true } },
    earlier: { [id]: [step] },
  };
  const read = readProject(JSON.stringify(saved))!;
  for (const s of [read.written[id]!.step, read.earlier[id]![0]!])
    expect(s.blocks[0]).toMatchObject({ visual: { source: "print('a\\nb')" } });
});
