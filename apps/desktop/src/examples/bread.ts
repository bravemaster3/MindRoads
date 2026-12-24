import { build, explain, practice, predict, text, visual } from "./build.ts";

const wiki = "https://en.wikipedia.org/wiki/";

export const bread = () =>
  build({
    slug: "bread",
    title: "Bake your first real loaf",
    summary:
      "Four ingredients, one bowl and an afternoon. Understand what happens in the dough, then bake a loaf you can change on purpose.",
    level: "starter",
    outcomes: [
      "Work out a bread recipe for any amount of flour",
      "Tell by touch when dough is ready to bake",
      "Bake a crusty loaf without a machine",
    ],
    assumedKnowledge: ["You can use a kitchen scale and an oven"],
    estimatedHours: 6,
    category: "crafts",
    tags: ["bread", "baking", "cooking"],
    sources: {
      gluten: ["Gluten", `${wiki}Gluten`],
      percentage: ["Baker percentage", `${wiki}Baker_percentage`],
      proofing: ["Proofing (baking technique)", `${wiki}Proofing_(baking_technique)`],
      maillard: ["Maillard reaction", `${wiki}Maillard_reaction`],
    },
    stages: [
      {
        title: "Understand the dough",
        steps: [
          {
            key: "gluten",
            title: "Why bread rises and a pancake does not",
            goal: "Explain how dough holds on to gas",
            minutes: 15,
            topics: {
              Gluten: "The elastic net that wheat protein forms once it is wet. It holds the gas.",
              Yeast: "A living fungus. It eats sugar and gives off carbon dioxide and flavour.",
              Kneading:
                "Stretching and folding lines up the net. Long rest does the same, only slower.",
            },
            blocks: [
              predict(
                "Yeast makes gas in dough and in a glass of sugar water. In the glass, the bubbles escape. **Why do they stay in the dough?**",
                "Because the dough has walls that stretch. Wet flour forms a net of protein, and the gas is caught in it like air in thousands of tiny balloons.",
              ),
              text(
                "Wheat flour holds two proteins that do little while they are dry. Add water, and they join into **gluten**, an elastic net. Knead the dough, or simply give it time, and the net grows stronger.\n\nYeast eats sugars in the flour and gives off carbon dioxide. The net catches it, and the dough rises. [[claim:trap]]",
              ),
              visual(
                {
                  type: "concept_map",
                  nodes: [
                    {
                      key: "water",
                      label: "Water",
                      detail:
                        "Wakes everything up. Without it, the proteins in flour stay apart and the yeast sleeps.",
                    },
                    {
                      key: "flour",
                      label: "Flour",
                      detail:
                        "Brings the two proteins of the net, and starch that turns into food for the yeast.",
                    },
                    {
                      key: "yeast",
                      label: "Yeast",
                      detail: "A living fungus. Warmth makes it work faster, cold slows it down.",
                    },
                    {
                      key: "gluten",
                      label: "Gluten net",
                      detail:
                        "Stretches without tearing. Kneading or a long rest makes it stronger.",
                    },
                    {
                      key: "gas",
                      label: "Gas bubbles",
                      detail: "Carbon dioxide. In a glass of water it would simply escape.",
                    },
                    { key: "rise", label: "Dough rises" },
                  ],
                  edges: [
                    { from: "water", to: "gluten" },
                    { from: "flour", to: "gluten", label: "protein" },
                    { from: "flour", to: "yeast", label: "food" },
                    { from: "yeast", to: "gas", label: "makes" },
                    { from: "gluten", to: "rise", label: "holds" },
                    { from: "gas", to: "rise", label: "pushes" },
                  ],
                },
                "Two things must meet: something that pushes and something that holds.",
                "Flour and water form gluten. Flour feeds yeast, which makes gas. Gluten holds the gas, and the dough rises.",
              ),
              text(
                "A common mistake is to add more yeast when bread stays flat. More gas does not help when the net is weak: it just leaks out faster. Time and kneading build the net. [[claim:time]]",
              ),
              practice({
                kind: "choice",
                prompt:
                  "Your loaf came out flat and dense, although the dough smelled strongly of yeast. What do you try first?",
                data: {
                  options: [
                    "Twice as much yeast",
                    "More kneading, or a longer rest",
                    "A hotter oven",
                    "Less water",
                  ],
                },
                answer: { correct: [1] },
                hints: [
                  "The smell says that the yeast was working. So was gas the problem?",
                  "Which of the four makes the net stronger?",
                ],
                explanation:
                  "The yeast made gas, but the net did not hold it. Kneading and rest both strengthen the gluten.",
              }),
              explain(
                "Explain to a friend why bread needs flour with gluten to rise well.",
                "gluten is an elastic net",
                "yeast makes gas",
                "the net traps the gas",
              ),
            ],
            claims: {
              trap: [
                "Gluten traps the gas that yeast makes, and that makes dough rise",
                [
                  "gluten",
                  "fermentation produces carbon dioxide bubbles, which, trapped by the gluten network, cause the dough to rise.",
                ],
              ],
              time: [
                "Very wet dough that rests for a long time needs no kneading",
                ["gluten", "very wet doughs left to rise for a long time require no kneading"],
              ],
            },
          },
          {
            key: "ratio",
            title: "One rule for every recipe",
            goal: "Work out the ingredients for any amount of flour",
            minutes: 20,
            topics: {
              "Baker's percentage":
                "Every ingredient is compared with the flour, which always counts as 100%.",
              Hydration:
                "Water as a share of flour. 60% gives a firm dough, 80% a sticky one with big holes.",
            },
            blocks: [
              predict(
                "A recipe uses 500 g of flour and 350 g of water. You only have 300 g of flour. **How much water do you need?**",
                "210 g. The water was 70% of the flour, and 70% of 300 g is 210 g. You just used the way bakers think.",
              ),
              text(
                "Bakers do not remember recipes in grams. They measure everything against the flour, which always counts as 100%. This is the **baker's percentage**. [[claim:flour]]\n\nThe loaf in this roadmap is:",
              ),
              visual(
                {
                  type: "compare_table",
                  columns: ["Ingredient", "Share", "For 500 g flour"],
                  rows: [
                    ["Flour", "100%", "500 g"],
                    ["Water", "70%", "350 g"],
                    ["Salt", "2%", "10 g"],
                    ["Instant yeast", "1%", "5 g"],
                  ],
                },
                "The shares add up to more than 100%, and that is correct.",
                "Flour 100 percent, water 70, salt 2 and yeast 1. For 500 grams of flour: 350 grams of water, 10 of salt and 5 of yeast.",
              ),
              visual(
                {
                  type: "plot",
                  xLabel: "Flour (g)",
                  yLabel: "Water (g)",
                  x: [0, 1000],
                  y: [0, 900],
                  curves: [{ label: "Water needed", formula: "x * share / 100" }],
                  sliders: [
                    {
                      key: "share",
                      label: "Water share (%)",
                      min: 55,
                      max: 85,
                      step: 1,
                      value: 70,
                    },
                  ],
                },
                "Move the slider. At 60% the dough is firm. Near 80% it is sticky and gives bigger holes.",
                "A straight line: the more flour, the more water. A slider changes how steep it is.",
              ),
              {
                type: "worked_example",
                problem:
                  "You want a wetter loaf from 400 g of flour, with 75% water. What do you weigh?",
                parts: [
                  { text: "Flour is 100%, so that is 400 g.", hidden: false },
                  { text: "Water: $400 \\times 0.75 = 300$ g.", hidden: false },
                  { text: "Salt: $400 \\times 0.02 = 8$ g.", hidden: true },
                  { text: "Yeast: $400 \\times 0.01 = 4$ g.", hidden: true },
                ],
              },
              practice({
                kind: "numeric",
                prompt: "You bake for friends with 800 g of flour and 65% water. How much water?",
                data: { unit: "g" },
                answer: { value: 520, tolerance: 0 },
                hints: [
                  "Which amount counts as 100%?",
                  "Ten percent of 800 g is 80 g. How many of those do you need?",
                  "Calculate $800 \\times 0.65$.",
                ],
                explanation: "$800 \\times 0.65 = 520$ g.",
              }),
              explain(
                "Why is it useful to measure against the flour instead of the whole dough?",
                "the flour is always 100%",
                "every amount scales with the flour",
              ),
            ],
            claims: {
              flour: [
                "A baker's percentage compares each ingredient with the weight of the flour",
                [
                  "percentage",
                  "Baker's percentage expresses a ratio in percentages of each ingredient's weight to the total flour weight",
                ],
              ],
            },
          },
        ],
      },
      {
        title: "Bake it",
        steps: [
          {
            key: "rise",
            title: "Let time do the work",
            goal: "Judge by touch when dough has risen enough",
            minutes: 30,
            topics: {
              "First rise": "The whole dough rests until it is about twice as large.",
              Proofing: "The second rest, after shaping.",
              "Poke test": "A gentle dent that fills in slowly means: ready to bake.",
            },
            blocks: [
              predict(
                "Two bowls hold the same dough. One stands in a warm kitchen, one in the fridge. **Which one rises more slowly, and is that bad?**",
                "The cold one, and it is not bad at all. Slow dough has more time to build flavour. Many bakers leave it in the fridge overnight on purpose.",
              ),
              text(
                "Dough rises twice. First as one big piece, then again after you shape it. The second rest is called **proofing**. [[claim:proof]]\n\nA clock cannot tell you when it is ready, because every kitchen has another temperature. Your finger can.",
              ),
              visual(
                {
                  type: "flow",
                  direction: "down",
                  nodes: [
                    { key: "mix", label: "Mix and knead" },
                    { key: "first", label: "First rise, until doubled" },
                    { key: "shape", label: "Shape the loaf" },
                    { key: "second", label: "Second rise" },
                    {
                      key: "poke",
                      label: "Poke it gently",
                      detail: "Use a wet finger, about one centimetre deep.",
                    },
                    { key: "bake", label: "Bake" },
                  ],
                  edges: [
                    { from: "mix", to: "first" },
                    { from: "first", to: "shape" },
                    { from: "shape", to: "second" },
                    { from: "second", to: "poke" },
                    { from: "poke", to: "second", label: "springs back at once" },
                    { from: "poke", to: "bake", label: "fills in slowly" },
                  ],
                },
                "The poke test decides, not the clock.",
                "Mix, first rise, shape, second rise, then poke. If the dent springs back at once, wait longer. If it fills in slowly, bake.",
              ),
              visual(
                {
                  type: "illustration",
                  svg: `<svg viewBox="0 0 330 120"><g stroke="var(--mr-ink)" stroke-width="2" fill="var(--mr-line-5)" fill-opacity="0.25"><path d="M10 80C10 40 90 40 90 80Z"/><path d="M120 80C120 35 155 36 158 48C162 58 166 48 170 42C185 38 200 50 200 80Z"/><path d="M230 80C230 60 255 52 262 66C270 80 280 66 290 62C305 60 310 70 310 80Z"/></g><g text-anchor="middle" font-size="13"><text x="50" y="100">too early</text><text x="160" y="100">ready</text><text x="270" y="100">too late</text></g></svg>`,
                },
                "After a poke: too early, the dent is gone. Ready, a small dent stays. Too late, the dough sinks.",
                "Three pieces of dough after a poke. The first is smooth again, the second keeps a small dent, the third has sunk.",
              ),
              practice({
                kind: "order",
                prompt: "From flour to oven:",
                data: {
                  items: ["Shape the loaf", "Poke test", "Knead", "Second rise", "First rise"],
                },
                answer: { order: [2, 4, 0, 3, 1] },
                hints: [
                  "What must exist before you can shape it?",
                  "Shaping sits between the two rises.",
                ],
                explanation: "Knead, first rise, shape, second rise, poke test. Then bake.",
              }),
              practice({
                kind: "do_it_offline",
                prompt: "Make the dough with 500 g of flour, and let it rise.",
                data: {
                  checklist: [
                    "Weigh all four ingredients",
                    "Mix, then knead for ten minutes",
                    "Mark the height of the dough on the bowl",
                    "Wait until it has doubled, then shape it",
                  ],
                },
                answer: {
                  successLooksLike:
                    "The dough is smooth, has passed twice the height of your mark, and a dent fills in slowly.",
                },
                hints: [
                  "Sticky hands? Wet them instead of adding flour.",
                  "Cold kitchen? Just give it longer.",
                ],
                explanation: "You now know your own kitchen: note how long it took.",
              }),
            ],
            claims: {
              proof: [
                "Proofing is the last rest, after shaping and before baking",
                [
                  "proofing",
                  "is the specific term for allowing dough to rise after it has been shaped and before it is baked.",
                ],
              ],
            },
          },
          {
            key: "bake",
            title: "Heat, steam and a golden crust",
            goal: "Bake a loaf and explain where the crust comes from",
            minutes: 60,
            topics: {
              Steam: "Keeps the skin soft in the first minutes, so the loaf can still grow.",
              Browning:
                "Proteins and sugars react on the dry, hot outside. That makes colour and smell.",
            },
            blocks: [
              {
                type: "warning",
                body: "The oven, the pot and the steam are very hot. Use dry oven gloves, and keep your face away when you open the door.",
              },
              predict(
                "The inside of a loaf stays pale, however long you bake it. **Why does only the outside turn brown?**",
                "The inside is wet, and water keeps it near 100 °C. The outside dries, gets much hotter, and only then can it brown.",
              ),
              text(
                "The colour and much of the smell come from the **Maillard reaction** between proteins and sugars. It runs fast from about 140 °C. [[claim:brown]]\n\nSteam in the first minutes keeps the skin soft, so the loaf can still grow. A closed pot does that by itself. [[claim:steam]]",
              ),
              visual(
                {
                  type: "chart",
                  mark: "line",
                  xLabel: "Minutes in the oven",
                  yLabel: "Centre of the loaf (°C)",
                  points: [
                    { x: 0, y: 25 },
                    { x: 10, y: 45 },
                    { x: 20, y: 75 },
                    { x: 30, y: 92 },
                    { x: 40, y: 97 },
                  ],
                },
                "A typical shape, not a measurement: it climbs, then levels off just under 100 °C.",
                "The centre of the loaf warms from 25 degrees to 97 degrees in 40 minutes and levels off.",
              ),
              visual(
                {
                  type: "timeline",
                  events: [
                    {
                      when: "Before",
                      title: "Heat the pot",
                      detail: "30 minutes at 230 °C, empty and with its lid.",
                    },
                    {
                      when: "0 minutes",
                      title: "Loaf in, lid on",
                      detail: "Cut the top first, so it opens where you want.",
                    },
                    {
                      when: "25 minutes",
                      title: "Lid off",
                      detail: "Now the crust dries and browns.",
                    },
                    {
                      when: "40 minutes",
                      title: "Out and tap",
                      detail: "It sounds hollow when it is done.",
                    },
                    {
                      when: "80 minutes",
                      title: "Cut it",
                      detail: "It is still setting inside. Waiting is worth it.",
                    },
                  ],
                },
                "",
                "Heat the pot, bake 25 minutes with the lid, 15 without it, tap, then wait 40 minutes before cutting.",
              ),
              {
                type: "project",
                brief:
                  "Bake the loaf you shaped. Then **change one thing** next time, and only one.",
                checklist: [
                  "The crust is deep golden brown",
                  "The loaf sounds hollow when you tap it",
                  "You wrote down what you will change",
                ],
              },
              explain(
                "Why is the crust brown and the inside pale?",
                "the inside holds water",
                "the outside gets hotter than 100 °C",
                "browning needs that heat",
              ),
              {
                type: "resource",
                sourceId: "maillard",
                why: "Why coffee, toast and grilled meat smell so good: it is the same reaction.",
              },
            ],
            claims: {
              brown: [
                "The Maillard reaction runs fast from about 140 to 165 °C",
                ["maillard", "typically proceeds rapidly from around 140 to 165 °C"],
              ],
              steam: ["Steam at the start lets a loaf grow more", null],
            },
          },
        ],
      },
    ],
  });
