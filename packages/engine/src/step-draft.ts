import { z } from "zod";
import {
  Step,
  evaluate,
  newId,
  parseExpression,
  wordCount,
  MAX_QUOTE_WORDS,
  type Block,
  type Claim,
  type Exercise,
  type Id,
  type Topic,
} from "@mindroads/format";
import { hasSum, inventedSum } from "./health.ts";
import { slidIntoEnglish } from "./own-language.ts";
import { GOOD_FOR, picturesFor, type PictureKind } from "./pictures.ts";
import { mendCode } from "./python.ts";
import type { Subject } from "./project.ts";
import { wordsOf } from "@mindroads/retrieval/passages";
import { indexPage, matchQuote, type PageIndex } from "@mindroads/retrieval/quote";

/**
 * What a model is asked to return for one step. It is flatter than Step: models never invent
 * ids, sources or claim states, and never do sums. Code adds those.
 */
const text = (min: number, max: number) => z.string().min(min).max(max);
const Fact = z.strictObject({
  text: text(10, 240),
  passage: z.int().min(0).max(20),
  quote: z.string().max(400),
});
const prompt = text(10, 300);
const hints = z.array(text(5, 200)).length(2);
/** Comes before the answer in every kind: a model writes in this order, so it thinks first. */
const explanation = text(10, 300);
const Practice = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("choice"),
    prompt,
    options: z.array(text(1, 160)).min(2).max(5),
    explanation,
    correctOptions: z.array(z.int().min(1).max(5)).min(1).max(4),
    hints,
  }),
  z.strictObject({
    kind: z.literal("match"),
    prompt,
    explanation,
    pairs: z
      .array(z.strictObject({ left: text(1, 80), right: text(1, 120) }))
      .min(3)
      .max(5),
    hints,
  }),
  z.strictObject({
    kind: z.literal("fill"),
    prompt,
    explanation,
    accepted: z.array(text(1, 60)).min(1).max(4),
    hints,
  }),
  z.strictObject({
    kind: z.literal("numeric"),
    prompt,
    explanation,
    calculation: text(1, 120),
    unit: z.string().max(20),
    hints,
  }),
  z.strictObject({
    kind: z.literal("order"),
    prompt,
    explanation,
    items: z.array(text(1, 120)).min(3).max(6),
    hints,
  }),
  z.strictObject({
    kind: z.literal("do"),
    prompt,
    checklist: z.array(text(3, 160)).min(2).max(5),
    success: text(5, 240),
    explanation,
    hints,
  }),
]);
const KINDS = Object.keys(GOOD_FOR) as [PictureKind, ...PictureKind[]];

const KINDS_OF_TASK = Practice.options.map((x) => x.shape.kind.value);

/** More pictures cost the learner's time and the computer's. */
const MAX_DRAWINGS = 3;
/** What to draw. Card 0 is the picture of the whole step. */
const Picture = z.strictObject({
  card: z.int().min(0).max(6),
  // Before the kind: first what there is to see, then what can show it.
  shows: text(5, 300),
  type: z.enum(KINDS),
});

/** Code that belongs to one idea. The language is text for a tree of folders and files. */
const Snippet = z.strictObject({
  language: text(1, 20),
  code: z.string().max(2400),
  shows: z.string().max(240),
});

export const StepDraft = z.strictObject({
  title: text(3, 120),
  warning: z.string().max(300),
  inShort: z.array(text(5, 200)).min(2).max(4),
  explanation: z
    .array(
      z.strictObject({
        heading: text(3, 70),
        text: text(20, 700),
        snippet: Snippet.optional(),
        facts: z.array(Fact).max(2),
      }),
    )
    .min(2)
    .max(6),
  pictures: z.array(Picture).max(MAX_DRAWINGS),
  example: z.strictObject({
    problem: text(10, 300),
    parts: z.array(text(5, 240)).min(2).max(5),
  }),
  practice: z.array(Practice).min(1).max(7),
  explainBack: z.strictObject({
    prompt: text(10, 300),
    mustMention: z.array(text(2, 120)).min(2).max(4),
  }),
  readMore: z.array(z.strictObject({ passage: z.int().min(1).max(20), why: text(5, 200) })).max(2),
});
export type StepDraft = z.infer<typeof StepDraft>;

export const jsonSchemaOf = (schema: z.ZodType) => {
  const { $schema: _, ...rest } = z.toJSONSchema(schema, {
    // What the model writes, before code tidies it.
    io: "input",
    target: "draft-2020-12",
    override: ({ jsonSchema }) => {
      const { prefixItems } = jsonSchema;
      const [first] = prefixItems ?? [];
      if (!prefixItems || !first) return;
      // llama.cpp refuses a pair that is written as "these items and no others". All our pairs
      // hold one kind of thing, so a list of a fixed length says the same.
      delete jsonSchema.prefixItems;
      jsonSchema.items = first;
      jsonSchema.minItems = prefixItems.length;
      jsonSchema.maxItems = prefixItems.length;
    },
  });
  return rest;
};
/**
 * Lessons about programming show a snippet on every card, and the others get more pictures. No
 * number is forced: a model that needs one more draws the same again.
 */
export const stepDraftJsonSchema = (subject: Subject = "knowledge", about = "") => {
  const withCode = subject === "programming";
  const [kind, ...kinds] = picturesFor(subject, about);
  const pictures = Picture.extend({ type: z.enum([kind!, ...kinds]) }).array();
  const part = StepDraft.shape.explanation.element;
  const parts = (
    withCode ? part.required({ snippet: true }) : part.omit({ snippet: true })
  ).array();
  return jsonSchemaOf(
    StepDraft.extend({
      explanation: parts.min(3).max(6),
      pictures: pictures.min(withCode ? 1 : 2).max(MAX_DRAWINGS),
      practice: StepDraft.shape.practice.min(5),
    }),
  );
};

/** A comment that says what code would do teaches nobody to write it. */
const onlyRemarks = ({ language, code }: z.infer<typeof Snippet>) => {
  if (language === "text") return false;
  const lines = withoutFence(code)
    .split("\n")
    .filter((x) => x.trim());
  const real = lines.filter((x) => !/^\s*(?:#(?!include|\[|!)|\/\/|--|\/?\*|<!--)/.test(x));
  // Printing a result that nothing worked out is a remark too, unless printing is the lesson.
  const claimed = real.every((x) => /^\s*print\((["'])[^"']*\1\)\s*$/.test(x));
  return real.length === 0 || (claimed && lines.length - real.length >= 3);
};
/** One or two of them are left out later. If most are like that, the writer has to try again. */
const fewLines = (draft: StepDraft) => {
  const given = draft.explanation.flatMap((x) => (x.snippet?.code.trim() ? [x.snippet] : []));
  return given.filter(onlyRemarks).length * 2 > given.length
    ? ["most snippets have only comments. Write the real lines that do it"]
    : [];
};

/** A learner wants to see the idea at once. Longer texts go back to the writer. */
export const MAX_WORDS = 75;
const tooLong = (draft: StepDraft) =>
  draft.explanation.flatMap(({ text }, i) => {
    const words = wordCount(text);
    return words > MAX_WORDS
      ? [`explanation.${i}.text has ${words} words. Write at most 50, and leave the rest out`]
      : [];
  });

export interface Passage {
  sourceId: Id;
  title: string;
  text: string;
}

export interface QuoteReport {
  claim: string;
  passage: number;
  quote: string;
  result: "exact" | "close" | "not_found" | "no_such_passage" | "none_given";
}

export type BuildResult =
  | {
      ok: true;
      step: Step;
      quotes: QuoteReport[];
      /** Tasks that could not be used, with the reason. */
      dropped: string[];
      /** What to draw, the picture of the whole step first. */
      drawings: { type: PictureKind; shows: string; after: Id }[];
    }
  | { ok: false; errors: string[] };

export const describeIssues = (error: z.ZodError) =>
  error.issues.map((i) => `${i.path.join(".") || "answer"}: ${i.message}`);

/**
 * Models write \theta with one backslash, and then JSON reads \t as a tab. Inside a formula such
 * a character can only be the start of a command.
 */
const withFormulas = (key: string, given: unknown): unknown => {
  // A tab in code is a tab, and a dollar sign is no formula.
  if (typeof given !== "string" || key === "code") return given;
  // Some models write the sign for a new line out, next to a real one.
  const value = given.replace(/\\n(?=\s|$)/g, "\n");
  const mend = (formula: string) =>
    formula
      .replace(/\t(?=[a-z])/g, "\\t")
      .replace(/\f(?=[a-z])/g, "\\f")
      .replace(/[\b](?=[a-z])/g, "\\b")
      .replace(/\r(?=[a-z])/g, "\\r")
      .replace(/\n(?=(?:u|eq|abla|otin)(?![a-z]))/g, "\\n");
  return key === "tex" ? mend(value) : value.replace(/\$[^$]+\$/g, mend);
};

/** Models love long dashes and the interface does not (hard rule 11). Ranges keep a hyphen. */
export const withoutLongDashes = (value: unknown): unknown =>
  JSON.parse(
    JSON.stringify(value, withFormulas)
      .replace(/(?<=\d)\s?[\u2013\u2014]\s?(?=\d)/g, "-")
      .replace(/\s*[\u2013\u2014]\s*/g, ", "),
  );

/** Small models sometimes get stuck and write the same words until the space is full. */
export const stuckText = (value: unknown, key = ""): string | null => {
  // Code is full of indents, lines and long names. Only the same words again and again count.
  if (typeof value === "string" && key === "code")
    return /(.{12,80}?)\1{4,}/su.test(value.replace(/[^\p{L}\p{N}]+/gu, " ")) ? value : null;
  if (typeof value === "string") {
    if (
      /[^\s/.:]{45,}/u.test(
        value.replace(
          /\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Thai}/gu,
          " ",
        ),
      )
    )
      return value;
    return /(.{8,80}?)\1{3,}/su.test(value) ? value : null;
  }
  if (typeof value !== "object" || value === null) return null;
  for (const [name, inner] of Object.entries(value)) {
    const found = stuckText(inner, name);
    if (found !== null) return found;
  }
  return null;
};

/** The numbers in a text, without the zeros that change nothing. */
const numbersIn = (text: string) =>
  (text.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(",", "."));
/**
 * What makes a lesson poor, but not useless. The writer hears it once. A second time it would cost
 * the learner the whole lesson.
 */
const weakSpots = (draft: StepDraft, language: string) => {
  const { problem, parts } = draft.example;
  const given = new Set(numbersIn(problem));
  const used = numbersIn(parts.join(" "));
  const prompts = draft.practice.map((p) => p.prompt.trim().toLowerCase());
  const most = Math.max(
    ...KINDS_OF_TASK.map((k) => draft.practice.filter((p) => p.kind === k).length),
  );
  return [
    ...slidIntoEnglish(language, [problem, ...parts]).map((x) => `example: ${x}`),
    ...(given.size > 1 && !used.some((n) => given.has(n))
      ? ["example.parts do not solve example.problem. Use the numbers of the problem in them"]
      : []),
    ...(new Set(prompts).size < prompts.length
      ? ["two questions have the same prompt. Ask something else, and say in each what it is about"]
      : []),
    ...(draft.practice.some((p) => PASSAGE.test(JSON.stringify(p)))
      ? ["a question names a passage. The learner sees only the lesson"]
      : []),
    ...(most > 3 ? ["practice has too many questions of one kind. Use at least 4 kinds"] : []),
  ];
};

const inventedIn = (draft: StepDraft, given: string) =>
  [
    ["example", [draft.example.problem, ...draft.example.parts].join("\n")] as const,
    ...draft.explanation.map((x, i) => [`explanation.${i}`, x.text] as const),
  ].flatMap(([at, text]) =>
    hasSum(text) ? inventedSum(text, given).map((x) => `${at}: ${x}`) : [],
  );

/** The learner never sees the passages, so a remark about them means nothing to anybody. */
const withoutNotes = (text: string) =>
  text.replace(/\s*[([]\s*passages?\s+\d+[^()[\]]*(?:\([^()]*\)[^()[\]]*)*[)\]]/gi, "").trim();

/** "In passage 5": a question about something the learner cannot see. */
const PASSAGE = /\bpassages?\s+(?:n[o°]\s*)?\d/i;

/** The part of a long quote that says most of what the fact says. */
const shortened = (quote: string, fact: string): string => {
  const words = [...new Intl.Segmenter("und", { granularity: "word" }).segment(quote)].filter(
    (w) => w.isWordLike,
  );
  if (words.length <= MAX_QUOTE_WORDS) return quote;
  const wanted = new Set(wordsOf(fact));
  let best = { at: 0, hits: -1 };
  for (let at = 0; at + MAX_QUOTE_WORDS <= words.length; at += 1) {
    const part = words.slice(at, at + MAX_QUOTE_WORDS).map((w) => w.segment);
    const hits = new Set(wordsOf(part.join(" ")).filter((w) => wanted.has(w))).size;
    if (hits > best.hits) best = { at, hits };
  }
  const last = words[best.at + MAX_QUOTE_WORDS - 1]!;
  return quote.slice(words[best.at]!.index, last.index + last.segment.length);
};

/** The page's own words, not the model's. Null when the page does not have them. */
export const evidenceFor = (
  fact: string,
  quote: string,
  sourceId: string,
  page: PageIndex,
): Claim["evidence"][number] | null => {
  const match = matchQuote(quote, page);
  return match && { sourceId, quote: shortened(match.found, fact), matched: match.matched };
};

/** The fact must be something the part itself says. Otherwise its source proves nothing here. */
const saidIn = (fact: string, part: string) => {
  const words = wordsOf(fact).filter((w) => w.length > 3 || /\P{Script=Latin}/u.test(w));
  const said = new Set(wordsOf(part));
  return words.filter((w) => said.has(w)).length >= words.length * 0.5;
};

const roundTo = (value: number, digits: number) => Number(value.toPrecision(digits));
/** Models miscount. A picture stands behind the card that speaks about what it shows. */
const cardFor = (draft: StepDraft, { card, shows }: z.infer<typeof Picture>): number => {
  if (card === 0) return 0;
  const drawn = new Set(wordsOf(shows).filter((w) => w.length > 3));
  // The heading says best what a card is about.
  const score = ({ heading, text }: StepDraft["explanation"][number]) =>
    [...drawn].filter((w) => wordsOf(text).includes(w)).length +
    3 * wordsOf(heading).filter((w) => drawn.has(w)).length;
  const scores = draft.explanation.map(score);
  const best = Math.max(...scores);
  return best === 0 || scores[card - 1] === best ? card : scores.indexOf(best) + 1;
};

/** Same input, same order, and never the order it came in. */
const mixed = (count: number): number[] => {
  const order = Array.from({ length: count }, (_, i) => (i * 2 + 1) % (count | 1));
  const valid = order.map((x) => x % count);
  return new Set(valid).size === count && valid.some((x, i) => x !== i)
    ? valid
    : Array.from({ length: count }, (_, i) => count - 1 - i);
};

/** "A) ..., B) ...": the interface already numbers the options. Only when every one has its label. */
const withoutLabels = (options: string[]): string[] => {
  const label = (i: number) => new RegExp(`^\\(?(?:${"abcde"[i]}|${i + 1})[).:]\\s+(?=\\S)`, "i");
  return options.every((o, i) => label(i).test(o))
    ? options.map((o, i) => o.replace(label(i), ""))
    : options;
};

/** Models like to say behind an option why it is right. That gives the answer away. */
const withoutReasons = (options: string[]): string[] => {
  const short = options.map((o) => o.replace(/\s*\([^()]{20,}\)\s*$/, "").trim());
  return new Set(short).size === options.length && short.every(Boolean) ? short : options;
};

/** Models like to wrap code in a fence. */
export const withoutFence = (code: string) =>
  code
    .replace(/^\s*```[^\n]*\n/, "")
    .replace(/\n?```\s*$/, "")
    // A new line that was written out at the end of a remark hides the line of code behind it.
    .replace(/^(\s*(?:#|\/\/|--)[^\n"'`]*?)\\n(?=\S)/gm, "$1\n")
    .trimEnd();

const snippetOf = (s: z.infer<typeof Snippet> | undefined): Block[] => {
  const source = withoutFence(s?.code ?? "");
  if (!s || !source.trim() || onlyRemarks(s)) return [];
  const language = s.language.toLowerCase().trim();
  const visual = {
    type: "code" as const,
    language: /^[a-z0-9+#-]{1,20}$/.test(language) ? language : "text",
    source: mendCode(language, source),
  };
  const caption = s.shows.trim();
  return [{ id: newId(), type: "visual", visual, caption, altText: caption || visual.language }];
};

const exerciseOf = (p: z.infer<typeof Practice>): Exercise => {
  const common = {
    prompt: p.prompt,
    hints: p.hints,
    explanation: p.explanation,
  };
  switch (p.kind) {
    case "choice":
      if (p.correctOptions.some((n) => n > p.options.length))
        throw new Error("a correct option does not exist");
      if (new Set(p.correctOptions).size === p.options.length)
        throw new Error("every option is right");
      return {
        ...common,
        kind: "choice",
        data: { options: withoutReasons(withoutLabels(p.options)) },
        answer: { correct: [...new Set(p.correctOptions)].sort((a, b) => a - b).map((n) => n - 1) },
      };
    case "match": {
      const lefts = p.pairs.map((x) => x.left.trim());
      const rights = p.pairs.map((x) => x.right.trim());
      if (new Set(lefts).size < lefts.length || new Set(rights).size < rights.length)
        throw new Error("two pairs share a side, so more than one answer is right");
      const order = mixed(rights.length);
      return {
        ...common,
        kind: "match",
        data: { left: lefts, right: order.map((from) => rights[from]!) },
        answer: { pairs: lefts.map((_, i) => [i, order.indexOf(i)]) },
      };
    }
    case "fill": {
      if (!/_{3,}/.test(p.prompt)) throw new Error("there is no gap to fill");
      const longest = Math.max(...p.accepted.map((a) => wordCount(a)));
      if (longest > 5) throw new Error("the answer is too long to compare");
      return {
        ...common,
        kind: "short_answer",
        data: { maxWords: Math.max(1, longest) },
        answer: { accepted: p.accepted },
      };
    }
    case "numeric": {
      // What models write when the answer is not a number at all.
      if (/^\s*0?\s*$/.test(p.calculation)) throw new Error("the answer is not a number");
      // Compute, do not trust (SPEC 7.4 step 5).
      const value = evaluate(parseExpression(p.calculation), {});
      if (!Number.isFinite(value)) throw new Error("the calculation has no result");
      const answer = roundTo(value, 4);
      return {
        ...common,
        // The model may have written a wrong result in its explanation. Ours comes first.
        explanation: `$${answer}$${p.unit ? ` ${p.unit}` : ""}. ${p.explanation}`,
        kind: "numeric",
        data: { unit: p.unit },
        answer: { value: answer, tolerance: Math.abs(roundTo(value * 0.02, 2)) },
      };
    }
    case "order": {
      const order = mixed(p.items.length);
      const items = order.map((from) => p.items[from]!);
      return {
        ...common,
        kind: "order",
        data: { items },
        answer: { order: p.items.map((_, i) => order.indexOf(i)) },
      };
    }
    case "do":
      return {
        ...common,
        kind: "do_it_offline",
        data: { checklist: p.checklist },
        answer: { successLooksLike: p.success },
      };
  }
};

export interface StepFrame {
  id?: Id;
  title?: string;
  topics?: Topic[];
  /** For languages, where models count coffees when they are asked for a number. */
  noNumbers?: boolean;
  /** For health only: every text the lesson may take a formula from. See health.ts. */
  given?: string;
  /** BCP 47 tag. Left out where the lesson may be full of English, because it teaches it. */
  language?: string;
  /**
   * For the first attempt. Sends a lesson back that names nothing to check although there is
   * something to check it with, or that has other weak spots.
   */
  strict?: boolean;
}

/**
 * Turns an untrusted draft into a Step. A quote that is not in the passage is dropped and its
 * claim becomes "unsourced". A found quote only proves that the words exist, not that they
 * support the claim, so the claim stays at "partly_supported" until the judge has read both.
 */
export const buildStep = (
  input: unknown,
  goal: string,
  minutes: number,
  passages: Passage[],
  frame: StepFrame = {},
): BuildResult => {
  const parsed = StepDraft.safeParse(withoutLongDashes(input));
  if (!parsed.success) return { ok: false, errors: describeIssues(parsed.error) };
  const draft = parsed.data;
  const stuck = stuckText(draft);
  if (stuck !== null)
    return { ok: false, errors: [`this text repeats itself: ${stuck.slice(0, 60)}`] };
  const poor = [
    ...slidIntoEnglish(frame.language ?? "en", [
      ...draft.inShort,
      ...draft.explanation.map((x) => x.text),
    ]),
    ...(frame.strict && passages.length && !draft.explanation.some((x) => x.facts.length)
      ? ["there are no facts. Give 1 or 2 for every card that states something a passage proves"]
      : []),
    ...(frame.strict ? weakSpots(draft, frame.language ?? "en") : []),
    ...(frame.strict && frame.given !== undefined ? inventedIn(draft, frame.given) : []),
    ...tooLong(draft),
    ...fewLines(draft),
  ];
  if (poor.length) return { ok: false, errors: poor };

  const quotes: QuoteReport[] = [];
  const indexes = passages.map((p) => indexPage(p.text));
  const claims: Claim[] = [];
  const claimOf = (c: z.infer<typeof Fact>): Claim => {
    const report = (result: QuoteReport["result"]) =>
      quotes.push({ claim: c.text, passage: c.passage, quote: c.quote, result });
    const passage = passages[c.passage - 1];
    const index = indexes[c.passage - 1];
    if (c.passage === 0 || c.quote.trim() === "") report("none_given");
    else if (!passage || !index) report("no_such_passage");
    else {
      const evidence = evidenceFor(c.text, c.quote, passage.sourceId, index);
      report(evidence?.matched ?? "not_found");
      if (evidence)
        return {
          id: newId(),
          text: c.text,
          status: "partly_supported",
          evidence: [evidence],
        };
    }
    return { id: newId(), text: c.text, status: "unsourced", evidence: [] };
  };

  // One task that cannot be used must not cost a whole lesson.
  const dropped: string[] = [];
  const exercises = draft.practice.flatMap((p, i) => {
    try {
      if (PASSAGE.test(JSON.stringify(p))) throw new Error("it asks about a passage");
      if (p.kind === "numeric" && frame.noNumbers)
        throw new Error("a number says nothing about this subject");
      if (p.kind === "numeric" && frame.given !== undefined) {
        const [invented] = inventedSum(`${p.prompt}\n${p.explanation}`, frame.given);
        if (invented) throw new Error(invented);
      }
      return [exerciseOf(p)];
    } catch (error) {
      dropped.push(`practice.${i}: ${error instanceof Error ? error.message : String(error)}`);
      return [];
    }
  });
  const summary = newId();
  const cards = draft.explanation.map(() => newId());
  // First what there is to learn, then what tests it.
  const blocks: Block[] = [
    ...(draft.warning.trim()
      ? [{ id: newId(), type: "warning" as const, body: draft.warning }]
      : []),
    {
      id: summary,
      type: "text",
      // A list and nothing else: the reader shows it as the summary.
      body: draft.inShort.map((x) => `- ${withoutNotes(x).replace(/^[-*\s]+/, "")}`).join("\n"),
    },
    ...draft.explanation.flatMap((part, i): Block[] => {
      const own = part.facts
        // "Mistake: mixing up two types" names a mistake. There is nothing in it to prove.
        .filter((f) => !/^\s*\p{L}+\s*:/u.test(f.text) && saidIn(f.text, part.text))
        .map(claimOf);
      claims.push(...own);
      const marks = own.map((c) => `[[claim:${c.id}]]`).join(" ");
      return [
        {
          id: cards[i]!,
          type: "text",
          body: `**${part.heading.replaceAll("*", "")}**\n\n${withoutNotes(part.text)}${marks && ` ${marks}`}`,
        },
        ...snippetOf(part.snippet),
      ];
    }),
    {
      id: newId(),
      type: "worked_example",
      problem: draft.example.problem,
      parts: draft.example.parts.map((x) => ({ text: x, hidden: false })),
    },
    ...draft.readMore.flatMap((r, i, all): Block[] => {
      const id = passages[r.passage - 1]?.sourceId;
      const first = all.findIndex((x) => passages[x.passage - 1]?.sourceId === id) === i;
      return id && first
        ? [
            {
              id: newId(),
              type: "resource",
              sourceId: id,
              why: r.why.replace(/^This passage\b/, "This page"),
            },
          ]
        : [];
    }),
    ...exercises.map((exercise): Block => ({ id: newId(), type: "practice", exercise })),
    { id: newId(), type: "explain_back", ...draft.explainBack },
  ];
  const step = Step.safeParse({
    id: frame.id ?? newId(),
    title: frame.title ?? draft.title,
    goal,
    minutes,
    ...(frame.topics?.length ? { topics: frame.topics } : {}),
    blocks,
    claims,
  });
  return step.success
    ? {
        ok: true,
        step: step.data,
        quotes,
        dropped,
        // From top to bottom, and never two behind the same card.
        drawings: draft.pictures
          .map((x) => ({ ...x, card: cardFor(draft, x) }))
          .filter((x, i, all) => all.findIndex((y) => y.card === x.card) === i)
          .sort((x, y) => x.card - y.card)
          .map(({ card, type, shows }) => ({ type, shows, after: cards[card - 1] ?? summary })),
      }
    : { ok: false, errors: describeIssues(step.error) };
};
