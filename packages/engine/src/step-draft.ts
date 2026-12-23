import { z } from "zod";
import {
  Step,
  newId,
  wordCount,
  MAX_QUOTE_WORDS,
  type Block,
  type Claim,
  type Id,
} from "@mindroads/format";
import { indexPage, matchQuote } from "@mindroads/retrieval/quote";

/**
 * What a model is asked to return for one step. It is flatter than Step: models never invent
 * ids, sources or claim states. Code adds those.
 */
export const StepDraft = z.strictObject({
  title: z.string().min(3).max(120),
  predict: z.strictObject({
    question: z.string().min(10).max(400),
    reveal: z.string().min(10).max(600),
  }),
  explanation: z.array(z.string().min(40).max(900)).min(2).max(4),
  practice: z.strictObject({
    prompt: z.string().min(10).max(500),
    options: z.array(z.string().min(1).max(200)).min(3).max(4),
    correctOption: z.int().min(1).max(4),
    hints: z.array(z.string().min(5).max(300)).min(2).max(3),
    explanation: z.string().min(10).max(600),
  }),
  explainBack: z.strictObject({
    prompt: z.string().min(10).max(300),
    mustMention: z.array(z.string().min(2).max(120)).min(2).max(4),
  }),
  claims: z
    .array(
      z.strictObject({
        text: z.string().min(10).max(300),
        passage: z.int().min(0).max(20),
        quote: z.string().max(300),
      }),
    )
    .min(2)
    .max(6),
});
export type StepDraft = z.infer<typeof StepDraft>;

export const stepDraftJsonSchema = () => {
  const { $schema: _, ...schema } = z.toJSONSchema(StepDraft, { target: "draft-2020-12" });
  return schema;
};

export interface Passage {
  sourceId: Id;
  title: string;
  text: string;
}

export interface QuoteReport {
  claim: string;
  passage: number;
  quote: string;
  result: "exact" | "close" | "not_found" | "too_long" | "no_such_passage" | "none_given";
}

export type BuildResult =
  { ok: true; step: Step; quotes: QuoteReport[] } | { ok: false; errors: string[] };

const describe = (error: z.ZodError) =>
  error.issues.map((i) => `${i.path.join(".") || "step"}: ${i.message}`);

/**
 * Turns an untrusted draft into a Step. A quote that is not in the passage is dropped and its
 * claim becomes "unsourced". A found quote only proves that the words exist, not that they
 * support the claim, so the claim stays at "partly_supported" until the judge (SPEC 7.4 step 4,
 * Phase 2) has read both.
 */
export const buildStep = (
  input: unknown,
  goal: string,
  minutes: number,
  passages: Passage[],
): BuildResult => {
  const parsed = StepDraft.safeParse(input);
  if (!parsed.success) return { ok: false, errors: describe(parsed.error) };
  const draft = parsed.data;
  if (draft.practice.correctOption > draft.practice.options.length)
    return { ok: false, errors: ["practice.correctOption: this option does not exist"] };

  const quotes: QuoteReport[] = [];
  const indexes = passages.map((p) => indexPage(p.text));
  const claims = draft.claims.map((c): Claim => {
    const report = (result: QuoteReport["result"]) =>
      quotes.push({ claim: c.text, passage: c.passage, quote: c.quote, result });
    const unsourced: Claim = { id: newId(), text: c.text, status: "unsourced", evidence: [] };
    const passage = passages[c.passage - 1];
    const index = indexes[c.passage - 1];
    if (c.passage === 0 || c.quote.trim() === "") report("none_given");
    else if (!passage || !index) report("no_such_passage");
    else if (wordCount(c.quote) > MAX_QUOTE_WORDS) report("too_long");
    else {
      const match = matchQuote(c.quote, index);
      report(match?.matched ?? "not_found");
      if (match)
        return {
          id: newId(),
          text: c.text,
          status: "partly_supported",
          // The page's own words, not the model's.
          evidence: [{ sourceId: passage.sourceId, quote: match.found, matched: match.matched }],
        };
    }
    return unsourced;
  });

  const blocks: Block[] = [
    { id: newId(), type: "predict", ...draft.predict },
    ...draft.explanation.map((body): Block => ({ id: newId(), type: "text", body })),
    {
      id: newId(),
      type: "practice",
      exercise: {
        kind: "choice",
        prompt: draft.practice.prompt,
        hints: draft.practice.hints,
        explanation: draft.practice.explanation,
        data: { options: draft.practice.options },
        answer: { correct: [draft.practice.correctOption - 1] },
      },
    },
    { id: newId(), type: "explain_back", ...draft.explainBack },
  ];
  const step = Step.safeParse({ id: newId(), title: draft.title, goal, minutes, blocks, claims });
  return step.success
    ? { ok: true, step: step.data, quotes }
    : { ok: false, errors: describe(step.error) };
};
