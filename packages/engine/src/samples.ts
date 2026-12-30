/** What a well behaved model answers. For tests only. */
export const scope = {
  risk: "none",
  subject: "science_maths_or_engineering",
  field: "voltage",
  title: "Measure the world",
  summary: "Build circuits that notice light and heat.",
  outcomes: ["Read a sensor", "Choose a resistor", "Find a fault"],
  assumedKnowledge: [],
  queries: ["Voltage divider", "Resistor divider", "Voltage", "Resistors"],
};
export const stages = {
  stages: [
    { title: "First light", goal: "Light a lamp" },
    { title: "Read it", goal: "Read a sensor" },
  ],
};
export const plan = (first: number) => ({
  steps: [0, 1].map((i) => ({
    title: `Step number ${first + i}`,
    goal: "Choose two resistors.",
    minutes: 20,
    // 60 does not exist and must be ignored.
    needs: first + i === 1 ? [] : [first + i - 1, 60],
    topics: [
      { label: "Ratio", detail: "Two resistors share the voltage." },
      { label: "Load", detail: "What you connect changes the result." },
    ],
    search: "Voltage divider",
  })),
});
/** One more stage. Its steps go on from the four that are there. */
export const more = {
  title: "Show it",
  goal: "Show the readings to others",
  steps: ["Draw the readings", "Send them", "Put it together"].map((title, i) => ({
    ...plan(5 + i).steps[0]!,
    title,
    needs: i === 0 ? [2] : [4 + i],
  })),
};
export const step = {
  title: "Dividers",
  warning: "",
  inShort: ["Two resistors share the voltage.", "The larger one gets the larger share."],
  pictures: [{ card: 0, type: "formula", shows: "The divider formula" }],
  explanation: [
    {
      heading: "What it does",
      text: "A divider lowers the voltage, in proportion to its two resistors.",
      facts: [
        {
          text: "A divider lowers the voltage in proportion to its resistors",
          passage: 1,
          quote: "lowers the voltage in proportion to its two resistors",
        },
      ],
    },
    {
      heading: "A common mistake",
      text: "People often forget what is connected behind the divider.",
      facts: [],
    },
  ],
  example: { problem: "Halve 10 V.", parts: ["Take two equal resistors.", "Measure 5 V."] },
  practice: [
    {
      kind: "choice",
      prompt: "Which pair halves the voltage?",
      options: ["1k and 1k", "1k and 3k", "1k and 9k"],
      explanation: "Equal resistors share equally.",
      correctOptions: [1],
      hints: ["What is the ratio?", "Compare the two."],
    },
  ],
  explainBack: { prompt: "Explain a divider.", mustMention: ["ratio", "resistors"] },
  readMore: [{ passage: 1, why: "It has more examples." }],
};
export const drawing = {
  visual: { type: "formula", tex: "V_2 = V \\frac{R_2}{R_1 + R_2}" },
  caption: "Watch the ratio.",
  altText: "The formula of a voltage divider.",
};

/** A second solution of a worked example that asks for no number, and nothing wrong in it. */
export const solution = {
  given: "Two parts share one voltage.",
  doubt: "",
  canBeSolved: "yes",
  steps: ["The rule holds, because both parts share the voltage."],
  asksFor: "something_else",
  results: [],
  answer: "It is as the lesson says.",
};
export const nothingWrong = {
  wrong: "",
  problem: "The problem as it is.",
  parts: ["The first step.", "The last step."],
};
