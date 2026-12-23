import type { Visual } from "@mindroads/format";
import type { Passage } from "@mindroads/engine";

/** Test content, not interface text: one spec per drawing library. */
export const samples: { altText: string; visual: Visual }[] = [
  {
    altText: "Gravity and sideways speed together make an orbit.",
    visual: {
      type: "concept_map",
      nodes: [
        { key: "g", label: "Gravity" },
        { key: "v", label: "Sideways speed" },
        { key: "o", label: "Orbit" },
      ],
      edges: [
        { from: "g", to: "o" },
        { from: "v", to: "o" },
      ],
    },
  },
  {
    altText: "Mix, rise, shape, bake. If the dough has not doubled, it rises longer.",
    visual: {
      type: "flow",
      direction: "down",
      nodes: [
        { key: "mix", label: "Mix flour & water" },
        { key: "rise", label: "Let it rise" },
        { key: "end", label: 'Doubled? "Yes" -> bake' },
      ],
      edges: [
        { from: "mix", to: "rise" },
        { from: "rise", to: "end", label: "1 hour" },
      ],
    },
  },
  {
    altText: "Gravity falls from 9.8 at the ground to 8.7 at 400 km and 0.2 at 36,000 km.",
    visual: {
      type: "chart",
      mark: "line",
      xLabel: "Height (km)",
      yLabel: "Gravity (m/s²)",
      points: [
        { x: 0, y: 9.81 },
        { x: 400, y: 8.69 },
        { x: 2000, y: 5.68 },
        { x: 10000, y: 1.49 },
        { x: 20000, y: 0.57 },
        { x: 35786, y: 0.22 },
      ],
    },
  },
  {
    altText: "Triangle ABC inside a circle around A. Point C can be moved.",
    visual: {
      type: "geometry",
      bounds: [-4, -3, 4, 3],
      points: [
        { key: "a", label: "A", x: 0, y: 0, movable: false },
        { key: "b", label: "B", x: 2, y: 0, movable: false },
        { key: "c", label: "C", x: 1, y: 1.7, movable: true },
      ],
      shapes: [
        { kind: "circle", centre: "a", through: "b" },
        { kind: "polygon", corners: ["a", "b", "c"] },
      ],
    },
  },
  {
    altText: "Orbital speed equals the square root of G times M divided by r.",
    visual: { type: "formula", tex: "v = \\sqrt{\\frac{G M}{r}}" },
  },
  {
    altText: "Eight notes going up the C major scale.",
    visual: { type: "music", abc: "X:1\nM:4/4\nL:1/4\nQ:1/4=160\nK:C\nC D E F | G A B c |]" },
  },
  {
    altText: "The structure of caffeine.",
    visual: { type: "molecule", smiles: "CN1C=NC2=C1C(=O)N(C(=O)N2C)C" },
  },
  {
    altText: "A Python function for orbital speed.",
    visual: {
      type: "code",
      language: "python",
      source:
        'def speed(gm, r):\n    """Circular orbit, in m/s."""\n    return (gm / r) ** 0.5  # <b>text</b>',
    },
  },
  {
    altText: "Paris, Stockholm and Lomé on a map grid.",
    visual: {
      type: "map",
      places: [
        { label: "Paris", lon: 2.35, lat: 48.86 },
        { label: "Stockholm", lon: 18.07, lat: 59.33 },
        { label: "Lomé", lon: 1.22, lat: 6.13 },
      ],
    },
  },
  {
    altText: "Yeast and sourdough compared.",
    visual: {
      type: "compare_table",
      columns: ["Property", "Yeast", "Sourdough"],
      rows: [
        ["Rising time", "1 to 2 hours", "4 to 12 hours"],
        ["Taste", "Mild", "Sour"],
      ],
    },
  },
];

/** Written for this check, so nobody's text is redistributed. */
export const orbitGoal = "Explain why a space station stays in orbit although gravity pulls on it";
export const orbitPassages: Passage[] = [
  {
    sourceId: "01KD5M0000000000000000000A",
    title: "Notes on gravity and height",
    text: `Gravity does not stop at the edge of the atmosphere. At a height of 400 kilometres, where the space station flies, gravity is still about 89 percent as strong as it is on the ground. Astronauts inside the station float because the station and everything in it fall together, not because gravity is missing. A person in a falling lift would float in the same way for a short moment.`,
  },
  {
    sourceId: "01KD5M0000000000000000000B",
    title: "Notes on sideways speed",
    text: `Isaac Newton imagined a cannon on a very high mountain. A slow cannonball lands close to the mountain. A faster one lands farther away. If the ball is fast enough, the ground curves away beneath it as quickly as it falls, so it never lands. That path is an orbit. Near the Earth the required speed is about 7.8 kilometres per second. The space station needs roughly 92 minutes for one trip around the Earth. If it lost its sideways speed, it would fall straight down like any other object. Thin air at this height slows the station a little, so engines must push it back up from time to time.`,
  },
];
