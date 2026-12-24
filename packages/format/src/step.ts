import { z } from "zod";
import { HttpsUrl, Id, Inline, wordCount } from "./primitives.ts";
import { Visual } from "./visual.ts";

const common = {
  prompt: Inline,
  hints: z.array(Inline).min(2).max(4),
  explanation: Inline,
};
const unique = (items: string[]) => new Set(items).size === items.length;

export const Exercise = z
  .discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("choice"),
      ...common,
      data: z.strictObject({ options: z.array(Inline).min(2).max(6) }),
      answer: z.strictObject({ correct: z.array(z.int().min(0)).min(1) }),
    }),
    z.strictObject({
      kind: z.literal("short_answer"),
      ...common,
      data: z.strictObject({ maxWords: z.int().min(1).max(100) }),
      answer: z.strictObject({ accepted: z.array(z.string().min(1)).min(1) }),
    }),
    z.strictObject({
      kind: z.literal("numeric"),
      ...common,
      data: z.strictObject({ unit: z.string().max(30) }),
      answer: z.strictObject({ value: z.number(), tolerance: z.number().min(0) }),
    }),
    z.strictObject({
      kind: z.literal("order"),
      ...common,
      data: z.strictObject({ items: z.array(Inline).min(2).max(10) }),
      answer: z.strictObject({ order: z.array(z.int().min(0)) }),
    }),
    z.strictObject({
      kind: z.literal("match"),
      ...common,
      data: z.strictObject({
        left: z.array(Inline).min(2).max(8),
        right: z.array(Inline).min(2).max(8),
      }),
      answer: z.strictObject({ pairs: z.array(z.tuple([z.int().min(0), z.int().min(0)])) }),
    }),
    z.strictObject({
      kind: z.literal("label_visual"),
      ...common,
      data: z.strictObject({ visual: Visual, slots: z.array(z.string()).min(1).max(12) }),
      answer: z.strictObject({ labels: z.array(z.string()).min(1).max(12) }),
    }),
    z.strictObject({
      kind: z.literal("do_it_offline"),
      ...common,
      data: z.strictObject({ checklist: z.array(Inline).min(1).max(10) }),
      answer: z.strictObject({ successLooksLike: Inline }),
    }),
  ])
  .superRefine((e, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    if (e.kind === "choice") {
      if (e.answer.correct.some((i) => i >= e.data.options.length))
        fail("a correct option does not exist");
      if (!unique(e.data.options)) fail("options must differ");
    }
    if (e.kind === "order") {
      const sorted = [...e.answer.order].sort((a, b) => a - b);
      if (sorted.length !== e.data.items.length || sorted.some((v, i) => v !== i))
        fail("order must use every item once");
    }
    if (
      e.kind === "match" &&
      e.answer.pairs.some(([l, r]) => l >= e.data.left.length || r >= e.data.right.length)
    )
      fail("a pair uses an item that does not exist");
    if (e.kind === "label_visual" && e.data.slots.length !== e.answer.labels.length)
      fail("every slot needs one label");
  });
export type Exercise = z.infer<typeof Exercise>;

/** Capitals, spaces and a last full stop do not make an answer wrong. */
const plain = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[`'"\u2018\u2019\u201c\u201d]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.!?;,\u3002]+$/, "");
export const isAccepted = (accepted: readonly string[], given: string): boolean =>
  plain(given) !== "" && accepted.some((a) => plain(a) === plain(given));

const id = { id: Id };
export const Block = z.discriminatedUnion("type", [
  z.strictObject({ ...id, type: z.literal("text"), body: Inline }),
  z.strictObject({ ...id, type: z.literal("predict"), question: Inline, reveal: Inline }),
  z.strictObject({
    ...id,
    type: z.literal("worked_example"),
    problem: Inline,
    parts: z.array(z.strictObject({ text: Inline, hidden: z.boolean() })).min(1),
  }),
  z.strictObject({
    ...id,
    type: z.literal("visual"),
    visual: Visual,
    caption: Inline,
    altText: z.string().min(1),
  }),
  z.strictObject({ ...id, type: z.literal("practice"), exercise: Exercise }),
  z.strictObject({
    ...id,
    type: z.literal("explain_back"),
    prompt: Inline,
    mustMention: z.array(z.string().min(1)).min(1),
  }),
  z.strictObject({
    ...id,
    type: z.literal("project"),
    brief: Inline,
    checklist: z.array(z.string().min(1)).min(1),
  }),
  z.strictObject({ ...id, type: z.literal("resource"), sourceId: Id, why: Inline }),
  z.strictObject({ ...id, type: z.literal("warning"), body: Inline }),
]);
export type Block = z.infer<typeof Block>;

export const MAX_QUOTE_WORDS = 25;
export const Evidence = z.strictObject({
  sourceId: Id,
  quote: z
    .string()
    .min(1)
    .refine((q) => wordCount(q) <= MAX_QUOTE_WORDS, `quote has more than ${MAX_QUOTE_WORDS} words`),
  matched: z.enum(["exact", "close"]),
});
export type Evidence = z.infer<typeof Evidence>;

export const Claim = z
  .strictObject({
    id: Id,
    text: z.string().min(1),
    status: z.enum(["supported", "partly_supported", "unsourced", "disputed"]),
    evidence: z.array(Evidence),
  })
  .refine((c) => (c.status === "unsourced") === (c.evidence.length === 0), {
    message: "a claim is unsourced exactly when it has no evidence",
  });
export type Claim = z.infer<typeof Claim>;

export const Source = z.strictObject({
  id: Id,
  url: HttpsUrl,
  title: z.string().min(1),
  authors: z.array(z.string()).optional(),
  publisher: z.string().optional(),
  year: z.int().optional(),
  doi: z.string().optional(),
  licence: z.string().optional(),
  kind: z.enum(["encyclopedia", "paper", "textbook", "official", "news", "other"]),
  accessed: z.iso.datetime(),
});
export type Source = z.infer<typeof Source>;

const CLAIM_REF = /\[\[claim:([^\]]+)\]\]/g;
export const claimsUsedIn = (blocks: readonly Block[]): Set<Id> =>
  new Set(Array.from(JSON.stringify(blocks).matchAll(CLAIM_REF), (m) => m[1]!));

/** One thing the step covers. It is a branch on the map, and opens a short explanation. */
export const Topic = z.strictObject({
  id: Id,
  label: z.string().min(1).max(60),
  detail: Inline.min(1).max(600),
});
export type Topic = z.infer<typeof Topic>;

export const Step = z
  .strictObject({
    id: Id,
    title: z.string().min(1).max(160),
    goal: z.string().min(1),
    minutes: z.int().min(1).max(600),
    topics: z.array(Topic).max(10).optional(),
    blocks: z.array(Block).min(1),
    claims: z.array(Claim),
  })
  .superRefine((step, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    if (!unique(step.blocks.map((b) => b.id))) fail("block ids must be unique");
    if (!unique((step.topics ?? []).map((x) => x.id))) fail("topic ids must be unique");
    if (!unique(step.claims.map((c) => c.id))) fail("claim ids must be unique");
    const claims = new Set(step.claims.map((c) => c.id));
    for (const ref of claimsUsedIn(step.blocks))
      if (!claims.has(ref)) fail(`text refers to a missing claim: ${ref}`);
  });
export type Step = z.infer<typeof Step>;

export const stepJsonSchema = () => z.toJSONSchema(Step, { target: "draft-2020-12" });
