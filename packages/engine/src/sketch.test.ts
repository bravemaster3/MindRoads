import { Visual } from "@mindroads/format";
import { expect, it } from "vitest";
import { drawSketch, namesColour, Sketch, sketchProblems } from "./sketch.ts";

const sketch = (change: Partial<Sketch> = {}): Sketch => ({
  type: "sketch",
  plan: "Station A lies in the district, and station B does not.",
  width: 10,
  height: 6,
  grid: [],
  areas: [
    {
      label: "District",
      corners: [
        [1, 1],
        [5, 1],
        [5, 5],
        [1, 5],
      ],
    },
  ],
  circles: [],
  lines: [],
  points: [
    { label: "Station A", at: [3, 3] },
    { label: "Station B", at: [8, 3] },
  ],
  relations: [
    { a: "Station A", is: "inside", b: "District" },
    { a: "Station B", is: "outside", b: "District" },
  ],
  ...change,
});
const labelsOf = (svg: string) =>
  [...svg.matchAll(/<rect x="([\d.-]+)" y="([\d.-]+)" width="([\d.]+)" height="20" rx="4"/g)].map(
    (m) => m.slice(1).map(Number) as [x: number, y: number, w: number],
  );

it("becomes an illustration that the format accepts", () => {
  const visual = drawSketch(
    sketch({
      grid: [
        ["12", "14", "<b>"],
        ["9", "", "&"],
      ],
      areas: [],
      points: [{ label: 'A "b" & <c>', at: [1, 1] }],
      lines: [
        {
          label: "Road",
          points: [
            [0, 0],
            [3, 2],
          ],
          arrow: true,
        },
      ],
      circles: [{ label: "500 m", centre: [1, 1], radius: 0.8 }],
      relations: [],
    }),
  );
  expect(Visual.safeParse(visual).error).toBeUndefined();
});
it("believes what the model says about places only when the numbers say so too", () => {
  expect(sketchProblems(sketch())).toEqual([]);
  const wrong = sketch({ relations: [{ a: "Station B", is: "inside", b: "District" }] });
  expect(sketchProblems(wrong).join()).toContain("it is outside");
  const unknown = sketch({ relations: [{ a: "Station C", is: "inside", b: "District" }] });
  expect(sketchProblems(unknown).join()).toContain('names "Station C"');
});
it("knows inside, outside and overlaps for every shape", () => {
  const square = (label: string, x: number, y: number, size: number) => ({
    label,
    corners: [
      [x, y],
      [x + size, y],
      [x + size, y + size],
      [x, y + size],
    ] as [number, number][],
  });
  const s = sketch({
    width: 16,
    height: 12,
    areas: [square("Large", 0, 0, 6), square("Small", 0, 0, 2), square("Next", 6, 0, 4)],
    circles: [{ label: "Buffer", centre: [6, 6], radius: 2 }],
    lines: [
      {
        label: "Road",
        points: [
          [1, 3],
          [12, 3],
        ],
        arrow: false,
      },
    ],
    points: [],
    relations: [
      { a: "Small", is: "inside", b: "Large" },
      { a: "Large", is: "overlaps", b: "Small" },
      // They share a border.
      { a: "Next", is: "outside", b: "Large" },
      { a: "Buffer", is: "overlaps", b: "Large" },
      { a: "Road", is: "overlaps", b: "Large" },
      { a: "Road", is: "outside", b: "Buffer" },
    ],
  });
  expect(sketchProblems(s)).toEqual([]);
});
it("sends a sketch back that is empty, uneven, too large or names two things alike", () => {
  const bare = { areas: [], points: [], relations: [] };
  expect(sketchProblems(sketch(bare))).toHaveLength(1);
  expect(
    sketchProblems(
      sketch({
        ...bare,
        grid: [
          ["1", "2"],
          ["3", "4", "5"],
        ],
      }),
    ),
  ).toHaveLength(1);
  expect(sketchProblems(sketch({ width: 7 })).join()).toContain('"Station B" leaves the picture');
  const twins = sketch({
    points: [
      { label: "P", at: [1, 1] },
      { label: "P", at: [2, 2] },
    ],
    relations: [],
  });
  expect(sketchProblems(twins).join()).toContain("same label");
});
it("reads names for people, and notices colours", () => {
  const points = [{ label: "zone_ville", at: [1, 1] as [number, number] }];
  expect(Sketch.parse(sketch({ points, relations: [] })).points[0]!.label).toBe("zone ville");
  for (const text of ["le polygone rouge", "A blue circle", "die grüne Fläche"])
    expect(namesColour(text)).toBe(true);
  for (const text of ["Observez la couverture", "The bordered zone", "Les données ouvertes"])
    expect(namesColour(text)).toBe(false);
});
it("takes a grid of blanks for no grid", () => {
  const blank = Sketch.parse(sketch({ grid: [[" ", ""], [" "].concat(["", ""])] }));
  expect(blank.grid).toEqual([]);
  expect(sketchProblems(blank)).toEqual([]);
});
it("allows a polygon that crosses itself, because lessons warn about it", () => {
  const bow = {
    label: "Invalid",
    corners: [
      [1, 1],
      [5, 5],
      [5, 1],
      [1, 5],
    ] as [number, number][],
  };
  expect(sketchProblems(sketch({ areas: [bow], relations: [] }))).toEqual([]);
});
it("keeps names apart and inside the picture, also when places are close", () => {
  const points = [
    [3, 3],
    [3.4, 3],
    [3, 3.4],
    [9.9, 5.9],
    [0.1, 0.1],
  ].map((at, i) => ({ label: `A long name ${i}`, at: at as [number, number] }));
  const boxes = labelsOf(drawSketch(sketch({ points, relations: [] })).svg);
  expect(boxes).toHaveLength(6);
  boxes.forEach(([x, y, w], i) => {
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x + w).toBeLessThanOrEqual(480);
    for (const [x2, y2, w2] of boxes.slice(i + 1))
      expect(x + w <= x2 || x2 + w2 <= x || y + 20 <= y2 || y2 + 20 <= y).toBe(true);
  });
});
