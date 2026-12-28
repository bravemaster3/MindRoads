import {
  Visual,
  drawable,
  isAccepted,
  newId,
  seal,
  sourcesUsedBy,
  type Block,
  type Claim,
  type Content,
  type Exercise,
  type Id,
  type Step,
} from "@mindroads/format";
import { UnusableAnswerError, type PageFetcher } from "@mindroads/host";
import {
  extractPage,
  indexPage,
  matchQuote,
  citedIn,
  isTrusted,
  chunksOf,
  mixed,
  openConnectors,
  polite,
  type Connector,
  type Found,
  wordsOf,
} from "@mindroads/retrieval";
import { z } from "zod";
import {
  DRAW_VERSION,
  JUDGE_VERSION,
  PROOF_VERSION,
  REVIEW_VERSION,
  reviewDraft,
  SOLVE_VERSION,
  solveDraft,
  verdictDraft,
  drawMessages,
  judgeMessages,
  proofDraft,
  proofMessages,
  reviewMessages,
  solveMessages,
  type Asked,
  type Verdict,
} from "./check.prompt.ts";
import {
  codeLanguages,
  draftReady,
  hasSureSubject,
  keepDraft,
  stepAsText,
  withResourcesOf,
} from "./improve.ts";
import {
  ADD_VERSION,
  AddDraft,
  addMessages,
  SCOPE_VERSION,
  STAGES_VERSION,
  STEPS_VERSION,
  ScopeDraft,
  StagesDraft,
  StepsDraft,
  FitDraft,
  fitMessages,
  NAME_VERSION,
  NameDraft,
  nameMessages,
  scopeMessages,
  SUBJECTS,
  stagesMessages,
  stepsMessages,
} from "./plan.prompt.ts";
import { languageName, slidIntoEnglish } from "./own-language.ts";
import { isBoxes, picturesFor, type PictureKind } from "./pictures.ts";
import {
  aboutOf,
  isReady,
  plannedSteps,
  type Drawing,
  type PlannedStep,
  type Project,
  type Trouble,
  type Written,
} from "./project.ts";
import { mendCode } from "./python.ts";
import {
  buildStep,
  describeIssues,
  evidenceFor,
  jsonSchemaOf,
  stepDraftJsonSchema,
  stuckText,
  withoutFence,
  withoutLongDashes,
  type BuildResult,
} from "./step-draft.ts";
import {
  Cells,
  drawSketch,
  isAboutCells,
  namesColour,
  Sketch,
  sketchOf,
  sketchProblems,
} from "./sketch.ts";
import { STEP_WRITER_VERSION, stepWriterMessages } from "./step-writer.prompt.ts";

export interface Message {
  role: "system" | "user" | "assistant";
  content: string;
}
export interface Services {
  /**
   * Any model. It gets the words and the shape, and returns what it wrote. UnusableAnswerError
   * means that asking again may help. Any other error ends the job, and nothing is lost.
   */
  ask(request: {
    messages: Message[];
    schema: object;
    maxTokens: number;
    seed: number;
  }): Promise<unknown>;
  fetcher: PageFetcher;
  connectors?: Connector[];
}

/** One piece of work. Which one comes next follows from the project alone. */
export type Job =
  | { kind: "scope" }
  | { kind: "search"; query: string; done: number; total: number }
  | { kind: "stages" }
  | { kind: "steps"; stage: number; total: number }
  | { kind: "extend" }
  | { kind: "write" | "draw" | "check" | "improve"; step: Id };

/** What is being worked on: a new version if there is one, otherwise the step itself. */
const slotOf = (p: Project, id: Id): Written | undefined => p.drafts[id] ?? p.written[id];

export const nextJob = (p: Project): Job | null => {
  if (p.trouble) return null;
  if (!p.scope) return { kind: "scope" };
  if (!p.stages) {
    const open = p.scope.queries.filter((q) => !p.searched.includes(q));
    const total = p.scope.queries.length;
    if (open[0] && !p.withoutSources)
      return { kind: "search", query: open[0], done: total - open.length, total };
    return { kind: "stages" };
  }
  const stage = p.stages.findIndex((s) => s.steps === null);
  if (stage >= 0) return { kind: "steps", stage, total: p.stages.length };
  if (!p.approved) return null;
  const steps = plannedSteps(p);
  for (const { id } of steps) {
    const w = slotOf(p, id);
    if (w && !w.judged) return { kind: "check", step: id };
    if (w?.drawing) return { kind: "draw", step: id };
  }
  // The learner waits for these two, so they go before new steps.
  if (p.addition && !p.addition.stage && !p.addition.failed) return { kind: "extend" };
  const wish = steps.find(({ id }) => p.wishes[id] && !p.wishes[id].failed && !p.drafts[id]);
  if (wish) return { kind: "improve", step: wish.id };
  const waiting = steps.filter((s) => !p.written[s.id] && !p.failed[s.id]);
  const next = waiting.find((s) => s.id === p.first) ?? waiting[0];
  return next ? { kind: "write", step: next.id } : null;
};

/** Something can be done, and nobody asked to wait. */
export const canGoOn = (p: Project) => !p.paused && nextJob(p) !== null;

/**
 * Which roadmap gets the next job when several are waiting. What a learner sits and waits for goes
 * first: a plan, or a change. Then the lesson that is half done, the chosen roadmap, and the
 * others in the order in which they were asked for. Between two jobs nothing is lost, so nobody
 * has to be stopped for this.
 */
export const nextInLine = (
  projects: readonly Project[],
  now: { running: Id | null; ahead: Id | null },
): Project | null => {
  const waiting = projects
    .filter(canGoOn)
    // Ids begin with the time.
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  const rank = (p: Project) => {
    const { kind } = nextJob(p)!;
    if (kind === "check" || kind === "draw") return p.id === now.running ? 0 : 3;
    if (kind === "improve") return p.wishes[(nextJob(p) as { step: Id }).step]?.auto ? 3 : 1;
    if (kind !== "write") return 1;
    return p.id === now.ahead ? 2 : 3;
  };
  const best = Math.min(...waiting.map(rank));
  const first = waiting.filter((p) => rank(p) === best);
  const by = (id: Id | null) => first.find((p) => p.id === id);
  return by(now.ahead) ?? by(now.running) ?? first[0] ?? null;
};

export const isFinished = (p: Project) => {
  const steps = plannedSteps(p);
  return p.approved && steps.length > 0 && steps.every((s) => isReady(p, s.id));
};

export class GaveUp extends Error {}
const TRIES = 3;
/** Asks until the answer is usable. The model sees its own exact mistake. */
export const insist = async <T>(
  services: Services,
  messages: Message[],
  schema: object,
  maxTokens: number,
  read: (answer: unknown) => { ok: true; value: T } | { ok: false; errors: string[] },
): Promise<T> => {
  let talk = messages;
  let reason = "";
  for (let seed = 1; seed <= TRIES; seed += 1) {
    let answer: unknown;
    try {
      answer = await services.ask({ messages: talk, schema, maxTokens, seed });
    } catch (error) {
      if (!(error instanceof UnusableAnswerError)) throw error;
      reason = error.message;
      continue;
    }
    const result = read(answer);
    if (result.ok) return result.value;
    reason = result.errors.slice(0, 6).join("; ");
    talk = [
      ...messages,
      { role: "assistant", content: JSON.stringify(answer) },
      {
        role: "user",
        content: `That cannot be used: ${reason}. Return the whole JSON, corrected.`,
      },
    ];
  }
  throw new GaveUp(reason);
};
export const reading =
  <T>(schema: z.ZodType<T>, problems: (value: T) => string[] = () => []) =>
  (answer: unknown) => {
    const parsed = schema.safeParse(withoutLongDashes(answer));
    if (!parsed.success) return { ok: false as const, errors: describeIssues(parsed.error) };
    const stuck = stuckText(parsed.data);
    const errors = stuck === null ? problems(parsed.data) : [`this repeats: ${stuck.slice(0, 60)}`];
    return errors.length
      ? { ok: false as const, errors }
      : { ok: true as const, value: parsed.data };
  };

const noteProblem = (p: Project, kind: Trouble["kind"], message: string): Project => ({
  ...p,
  trouble: { kind, message },
});

const MAX_PAGES = 60;
const MAX_TEXT = 60_000;
/**
 * Search engines always answer something. The page has to speak about the question, and in one
 * place: a whole book on one page has every word somewhere.
 */
export const fits = (query: string, title: string, text: string) => {
  const wanted = [...new Set(wordsOf(query))].filter((w) => w.length > 2);
  return chunksOf({ sourceId: "", title, text }).some((c) => {
    const said = new Set(wordsOf(`${title} ${c.text}`));
    return wanted.filter((w) => said.has(w)).length >= wanted.length * 0.6;
  });
};

/** Room for a new page. What a step already quotes always stays. */
const makeRoom = (p: Project, pages: Project["pages"]) => {
  if (Object.keys(pages).length < MAX_PAGES) return;
  const quoted = JSON.stringify([p.written, p.drafts]);
  const old = Object.keys(pages).find((id) => !quoted.includes(id));
  if (old) delete pages[old];
};

/** With fewer pages than this, the names that the model gave were of little use. */
const FEW_PAGES = 4;

/** Looks up one thing and keeps the pages that can be read. */
const collect = async (p: Project, query: string, s: Services, alone = false) => {
  const pages = { ...p.pages };
  const have = new Set(Object.values(pages).map((x) => x.source.url));
  // Projects from before the field existed do without.
  const field = p.scope?.field ?? "";
  const about = aboutOf(p);
  const reader = polite(s.fetcher);
  let answered = false;
  let reason = "";
  /** The page as it came, or nothing when it is of no use here. */
  const read = async (found: Found, wanted: string | null): Promise<string | null> => {
    if (have.has(found.url)) return null;
    const page = found.text
      ? { body: "", fetchedAt: new Date().toISOString() }
      : await reader.fetchPage(found.url);
    const text = found.text ?? extractPage(page.body).text;
    if (text.length < 600 || (wanted !== null && !fits(wanted, found.title, text))) return null;
    have.add(found.url);
    makeRoom(p, pages);
    const id = newId();
    const { licence, year, ...rest } = found;
    pages[id] = {
      text: text.slice(0, MAX_TEXT),
      source: {
        id,
        url: rest.url,
        title: rest.title,
        publisher: rest.publisher,
        ...(licence ? { licence } : {}),
        ...(year ? { year } : {}),
        kind: rest.kind,
        accessed: page.fetchedAt,
      },
    };
    return page.body;
  };
  /** One page that cannot be read must not cost the others. */
  const tryRead = (found: Found, wanted: string | null) =>
    read(found, wanted).catch((error: unknown) => {
      reason = error instanceof Error ? error.message : String(error);
      return null;
    });
  // "Ownership" alone finds laws about guns. With "Rust" it finds the right page.
  const known = new Set(wordsOf(query));
  const wanted = alone || wordsOf(field).every((w) => known.has(w)) ? query : `${query} ${field}`;
  const subject = p.scope?.subject;
  const connectors = (s.connectors ?? openConnectors(s.fetcher)).filter(
    // "Rust" is a disease of wheat too. Papers only help where they are about the subject itself.
    ({ id }) =>
      id !== "papers" || (subject && ["maths_science", "knowledge", "craft"].includes(subject)),
  );
  // Different servers, so they can be asked at the same time.
  const found = await Promise.all(
    connectors.map(async (connector) => {
      const limit = connector.id === "wikipedia" || connector.id === "manuals" ? 2 : 1;
      try {
        const list = await connector.search(wanted, p.request.language, limit, {
          about,
          plain: query,
        });
        // These two know only some subjects. Finding nothing there says nothing.
        if (!["manuals", "papers"].includes(connector.id) || list.length) answered = true;
        return list;
      } catch (error) {
        // One silent server must not stop the rest. Nothing at all is handled by the caller.
        reason = error instanceof Error ? error.message : String(error);
        return [];
      }
    }),
  );
  for (const f of found.flat()) {
    // The field is only needed where the search had the whole of human knowledge to choose from.
    const open = new URL(f.url).hostname.startsWith("en.wiki");
    const body = await tryRead(f, open ? wanted : query);
    if (body === null) continue;
    if (f.translation) await tryRead(f.translation, null);
    if (f.kind !== "encyclopedia") continue;
    // Where a mistake can hurt, only public bodies and universities count.
    const works = citedIn(body, query, 8).filter((w) => !p.scope?.care || isTrusted(w.url));
    for (const work of works.slice(0, 2)) if (await tryRead(work, query)) break;
  }
  return { pages, answered, reason };
};

/** Makers and teachers before encyclopedias, and those before the rest of the web (SPEC 7.3). */
const TRUST = { official: 1.25, textbook: 1.25, other: 0.8 } as Record<string, number>;
const readable = (p: Project) =>
  Object.entries(p.pages).map(([sourceId, { source, text }]) => ({
    sourceId,
    title: source.title,
    text,
    ...(source.publisher ? { publisher: source.publisher } : {}),
    weight: TRUST[source.kind] ?? 1,
  }));
const passagesFor = (p: Project, step: PlannedStep) => {
  const query = [step.title, step.goal, step.search, ...step.topics.map((t) => t.label)].join(" ");
  return mixed(query, readable(p), 5);
};

const withWritten = (p: Project, id: Id, written: Written): Project =>
  p.drafts[id]
    ? { ...p, drafts: { ...p.drafts, [id]: written } }
    : { ...p, written: { ...p.written, [id]: written } };

/** Right behind the words it belongs to. */
const insertDrawing = (step: Step, block: Block, after: Id | undefined): Step => {
  const texts = step.blocks.flatMap((b, i) => (b.type === "text" ? [i] : []));
  const words = step.blocks.findIndex((b) => b.id === after);
  let at = (words >= 0 ? words : (texts[Math.min(1, texts.length - 1)] ?? 0)) + 1;
  // Code stays with the words it belongs to.
  while (step.blocks[at]?.type === "visual") at += 1;
  return { ...step, blocks: [...step.blocks.slice(0, at), block, ...step.blocks.slice(at)] };
};

/** Models that have no formula to show write sentences, code or arrows in LaTeX instead. */
export const formulaProblems = (tex: string): string[] => {
  const count = (part: RegExp) => tex.match(part)?.length ?? 0;
  const spoken = [...tex.matchAll(/\\(?:text|mathrm|textbf|textit)\s*\{([^{}]*)\}/g)];
  const words = spoken.flatMap((m) => wordsOf(m[1]!)).length;
  const symbols = tex
    .replace(/\\(?:text|mathrm|textbf|textit|operatorname|begin|end)\s*\{[^{}]*\}/g, " ")
    .replace(/\\[a-z]+/gi, " ");
  return [
    // Without \text the letters of a word are drawn as a product of slanted letters.
    ...(/\p{L}{4,}/u.test(symbols)
      ? ["tex has bare words. Use one letter for each quantity, or \\text{word} for a short name"]
      : []),
    ...(words > 6 || (words > 0 && /\\(?:long)?(?:left|right)arrow|\\to\b/i.test(tex))
      ? ["tex has too many words. Write only the formula, and put the words in the caption"]
      : []),
    ...(count(/\\begin\{/g) !== count(/\\end\{/g) || count(/(?<!\\)\{/g) !== count(/(?<!\\)\}/g)
      ? ["tex opens something that it does not close, or the other way round"]
      : []),
  ];
};
const MAX_TEX = 200;

/** Boxes that nothing connects are two drawings, or a list. */
export const isInPieces = ({
  nodes,
  edges,
}: {
  nodes: readonly { key: string }[];
  edges: readonly { from: string; to: string }[];
}): boolean => {
  const reached = new Set([nodes[0]!.key]);
  // Grows while it is walked through.
  for (const key of reached)
    for (const { from, to } of edges) {
      if (from === key) reached.add(to);
      if (to === key) reached.add(from);
    }
  return reached.size < nodes.length;
};

export const drawingSchema = (type: PictureKind) => {
  const schema = jsonSchemaOf(
    z.strictObject({
      visual: (type === "sketch" ? Sketch : type === "cells" ? Cells : drawable[type]) as z.ZodType,
      caption: z.string().min(5).max(200),
      altText: z.string().min(10).max(400),
    }),
  );
  // The format allows a node without details. A model has to write them.
  const { nodes, tex } = (
    schema as unknown as {
      properties: {
        visual: {
          properties: { nodes?: { items: { required: string[] } }; tex?: { maxLength: number } };
        };
      };
    }
  ).properties.visual.properties;
  // A model that has lost its way would go on for minutes.
  if (tex) tex.maxLength = MAX_TEX;
  if (nodes) nodes.items.required = [...new Set([...nodes.items.required, "detail"])];
  return schema;
};

const verdictStatus = (claim: Claim, verdict: Verdict | undefined): Claim => {
  switch (verdict) {
    case "supports":
      return { ...claim, status: "supported" };
    case "contradicts":
      return { ...claim, status: "disputed" };
    case "does_not_support":
      return { ...claim, status: "unsourced", evidence: [] };
    default:
      return claim;
  }
};

const used = (p: Project, ...versions: string[]): Project => ({
  ...p,
  prompts: [...new Set([...p.prompts, ...versions])],
});

/** A roadmap that teaches English may be full of it. */
const planInEnglish = (p: Project, texts: string[], subject: string = p.scope!.subject) =>
  subject === "language" ? [] : slidIntoEnglish(p.request.language, texts);

type StepDraft = z.infer<typeof StepsDraft>["steps"][number];
const stepProblems = (p: Project, before: PlannedStep[], steps: StepDraft[]) => {
  const titles = new Set(before.map((x) => x.title.toLowerCase()));
  const own = steps.map((x) => x.title.toLowerCase());
  return [
    ...(own.some((t, i) => titles.has(t) || own.indexOf(t) !== i)
      ? ["two steps have the same title, or repeat an earlier step"]
      : []),
    ...planInEnglish(
      p,
      steps.flatMap((x) => [x.title, x.goal, ...x.topics.map((t) => t.detail)]),
    ),
  ];
};
/** Numbers become ids. */
const placed = (before: PlannedStep[], steps: StepDraft[]): PlannedStep[] => {
  const ids = [...before.map((x) => x.id), ...steps.map(() => newId())];
  return steps.map((x, i) => {
    const number = before.length + i;
    // Only earlier steps count, so a circle cannot exist.
    const needs = [...new Set(x.needs)]
      .filter((n) => n >= 1 && n <= number)
      .map((n) => ids[n - 1]!);
    return {
      id: ids[number]!,
      title: x.title,
      goal: x.goal.replace(/[.\s]+$/, ""),
      minutes: x.minutes,
      needs: needs.length || !before.length ? needs : [before.at(-1)!.id],
      topics: x.topics.map((t) => ({ id: newId(), ...t })),
      search: x.search,
    };
  });
};

const planSteps = async (p: Project, at: number, s: Services): Promise<Project> => {
  const before = p.stages!.slice(0, at).flatMap((x) => x.steps ?? []);
  const draft = await insist(
    s,
    stepsMessages(p, at),
    jsonSchemaOf(StepsDraft),
    3000,
    reading(StepsDraft, ({ steps }) => stepProblems(p, before, steps)),
  );
  const steps = placed(before, draft.steps);
  return used(
    { ...p, stages: p.stages!.map((x, i) => (i === at ? { ...x, steps } : x)) },
    STEPS_VERSION,
  );
};

/** Proposes the steps that the learner misses. They wait beside the plan for a yes. */
const planMore = async (p: Project, s: Services): Promise<Project> => {
  const before = plannedSteps(p);
  const { steps, ...stage } = await insist(
    s,
    addMessages(p),
    jsonSchemaOf(AddDraft),
    3000,
    reading(AddDraft, (x) => [
      ...stepProblems(p, before, x.steps),
      ...planInEnglish(p, [x.title, x.goal]),
    ]),
  );
  return used(
    {
      ...p,
      addition: {
        ...p.addition!,
        stage: { id: newId(), ...stage, steps: placed(before, steps) },
      },
    },
    ADD_VERSION,
  );
};

/**
 * Early prompts sometimes took one subject for another, and that stays with a roadmap: a lesson
 * about maps was taught as music. So a subject from before is asked for once more.
 */
const settleSubject = async (p: Project, s: Services): Promise<Project> => {
  if (hasSureSubject(p)) return p;
  const shape = ScopeDraft.pick({ risk: true, field: true, subject: true });
  const subject = await insist(
    s,
    scopeMessages(p.request),
    jsonSchemaOf(shape),
    300,
    reading(shape),
  ).then(
    (x) => SUBJECTS[x.subject],
    (error: unknown) => {
      if (error instanceof GaveUp) return p.scope!.subject;
      throw error;
    },
  );
  return used({ ...p, scope: { ...p.scope!, subject } }, SCOPE_VERSION);
};

/** The longest title that was allowed. One of this length was cut in the middle of a word. */
const CUT = 69;
/**
 * A small model once called a roadmap about the piano "Programming Logic and Syntax". The plan is
 * made with the title in hand, so it is compared with what the learner typed.
 */
const settleName = async (p: Project, s: Services): Promise<Project> => {
  if (p.prompts.includes(NAME_VERSION)) return p;
  const done = used(p, NAME_VERSION);
  try {
    if (p.scope!.title.length < CUT) {
      const fit = await insist(
        s,
        fitMessages(p.request.topic, p.scope!),
        jsonSchemaOf(FitDraft),
        150,
        reading(FitDraft),
      );
      if (fit.same === "yes") return done;
    }
    const name = await insist(
      s,
      nameMessages(p),
      jsonSchemaOf(NameDraft),
      400,
      reading(NameDraft, (x) => [
        ...planInEnglish(p, [x.title, x.summary]),
        ...(x.title.length < CUT ? [] : ["title is too long. Use at most 7 words"]),
      ]),
    );
    return { ...done, scope: { ...p.scope!, ...name } };
  } catch (error) {
    // The name is not worth stopping for.
    if (error instanceof GaveUp) return done;
    throw error;
  }
};

const write = async (before: Project, id: Id, s: Services): Promise<Project> => {
  const p = await settleName(await settleSubject(before, s), s);
  const steps = plannedSteps(p);
  const at = steps.findIndex((x) => x.id === id);
  const plan = steps[at]!;
  let project = p;
  if (!p.withoutSources && !p.searched.includes(plan.search)) {
    const { pages } = await collect(p, plan.search, s);
    project = { ...p, pages, searched: [...p.searched, plan.search] };
  }
  const passages = passagesFor(project, plan);
  const coding = p.scope!.subject === "programming";
  const old = p.written[id]?.step;
  const wish = p.wishes[id]?.text;
  let first = true;
  const built = await insist(
    s,
    stepWriterMessages({
      title: plan.title,
      goal: plan.goal,
      topics: plan.topics,
      ...(steps[at - 1] ? { previousGoal: steps[at - 1]!.goal } : {}),
      ...(steps[at + 1] ? { nextGoal: steps[at + 1]!.goal } : {}),
      level: p.request.level,
      subject: p.scope!.subject,
      about: aboutOf(p),
      care: p.scope!.care,
      language: p.request.language,
      passages,
      rules: p.rules,
      ...(coding ? { languages: codeLanguages(p, id) } : {}),
      ...(old && wish ? { change: { text: stepAsText(old), wish } } : {}),
    }),
    stepDraftJsonSchema(p.scope!.subject, aboutOf(p)),
    coding ? 9000 : 7000,
    (answer) => {
      const result: BuildResult = buildStep(answer, plan.goal, plan.minutes, passages, {
        // Asked once. A model that still finds nothing must not cost the learner the lesson.
        strict: first,
        id,
        title: plan.title,
        topics: plan.topics,
        noNumbers: p.scope!.subject === "language",
        // A lesson that teaches English is full of it, whatever language explains it.
        ...(p.scope!.subject === "language" ? {} : { language: p.request.language }),
      });
      first = false;
      return result.ok ? { ok: true, value: result } : result;
    },
  );
  // Code belongs where the learner meets code. Elsewhere it is what a model picks when it is lost.
  const snippets = built.step.blocks.some((b) => b.type === "visual");
  const noCode = snippets || (!coding && !textOf(built.step).includes("`"));
  const allowed = picturesFor(p.scope!.subject, aboutOf(p));
  const [drawing = null, ...later] = built.drawings
    .map((d): Drawing =>
      !allowed.includes(d.type) || (d.type === "code" && noCode)
        ? { ...d, type: "concept_map" }
        : d.type === "sketch" && isAboutCells(d.shows)
          ? { ...d, type: "cells" }
          : d,
    )
    .filter((d, i, all) => !isBoxes(d.type) || all.findIndex((x) => isBoxes(x.type)) === i);
  const written: Written = {
    step: old ? withResourcesOf(old, built.step) : built.step,
    drawing,
    later,
    judged: false,
  };
  return used(
    old
      ? { ...project, drafts: { ...project.drafts, [id]: written } }
      : withWritten(project, id, written),
    STEP_WRITER_VERSION,
  );
};

/** What the judge reads: the line of the quote, and of a very long line the part around it. */
const AROUND = 1200;
export const around = (line: string, quote: string) => {
  const middle = Math.max(0, line.indexOf(quote)) + quote.length / 2;
  const start = Math.max(0, Math.min(Math.round(middle - AROUND / 2), line.length - AROUND));
  return line.slice(start, start + AROUND);
};

const judge = async (p: Project, claims: Claim[], s: Services): Promise<Claim[]> => {
  const open = claims.filter((c) => c.evidence.length > 0);
  if (open.length === 0) return claims;
  const pairs = open.map((c) => {
    const e = c.evidence[0]!;
    const match = matchQuote(e.quote, indexPage(p.pages[e.sourceId]!.text));
    return { claim: c.text, context: match ? around(match.context, match.found) : e.quote };
  });
  const shape = verdictDraft(pairs.length);
  const verdicts = await insist(s, judgeMessages(pairs), jsonSchemaOf(shape), 800, reading(shape));
  const verdictOf = new Map(
    open.map((c, i) => {
      const { verdict, missing } = verdicts[`n${i + 1}`]!;
      return [c.id, verdict === "supports" && missing.trim().length > 3 ? "partly" : verdict];
    }),
  );
  return claims.map((c) => (c.evidence.length ? verdictStatus(c, verdictOf.get(c.id)) : c));
};

/**
 * One more search for each fact that is not proven yet. The writer saw five passages and had a
 * lesson to think of. Here code picks the passages for the fact itself, out of every page.
 */
const prove = async (p: Project, id: Id, claims: Claim[], s: Services): Promise<Claim[]> => {
  const open = claims.filter((c) => c.status === "unsourced" || c.status === "partly_supported");
  const pages = readable(p);
  if (open.length === 0 || pages.length === 0) return claims;
  // The search words are English, so they also reach English pages from a lesson in Swahili.
  const search = plannedSteps(p).find((x) => x.id === id)?.search ?? "";
  const passages = [
    ...new Map(
      open
        .flatMap((c) => [...mixed(c.text, pages, 3), ...mixed(`${c.text} ${search}`, pages, 2)])
        .map((x) => [x.text, x]),
    ).values(),
  ].slice(0, 10);
  if (passages.length === 0) return claims;
  const shape = proofDraft(open.length);
  const proofs = await insist(
    s,
    proofMessages(
      open.map((c) => c.text),
      passages,
    ),
    jsonSchemaOf(shape),
    1200,
    reading(shape),
  );
  const found = open.flatMap((c, i): Claim[] => {
    const { passage, quote } = proofs[`n${i + 1}`]!;
    const from = passages[passage - 1];
    const evidence = from && evidenceFor(c.text, quote, from.sourceId, indexPage(from.text));
    return evidence ? [{ ...c, status: "partly_supported", evidence: [evidence] }] : [];
  });
  const better = new Map((await judge(p, found, s)).map((c) => [c.id, c]));
  return claims.map((c) => {
    const now = better.get(c.id);
    // Half a proof is only worth something where there was none.
    return now && (now.status === "supported" || c.status === "unsourced") ? now : c;
  });
};

const textOf = (step: Step) =>
  step.blocks
    .flatMap((b) => {
      if (b.type === "text") return [b.body.replace(/\s*\[\[claim:\w+\]\]/g, "")];
      return b.type === "visual" && b.visual.type === "code" ? [b.visual.source] : [];
    })
    .join("\n\n");

/** Mends code that would not run. Nothing is run here, so it is only a second pair of eyes. */
const review = async (p: Project, step: Step, s: Services): Promise<Step> => {
  const snippets = step.blocks.flatMap((b) =>
    b.type === "visual" && b.visual.type === "code" && b.visual.language !== "text"
      ? [{ id: b.id, shows: b.caption, ...b.visual }]
      : [],
  );
  if (snippets.length === 0) return step;
  const taught = Object.entries(p.pages).flatMap(([sourceId, { source, text }]) =>
    source.kind === "official" || source.kind === "textbook"
      ? [{ sourceId, title: source.title, text }]
      : [],
  );
  const manuals = mixed(snippets.map((x) => x.source).join("\n"), taught, 5);
  const shape = reviewDraft(snippets.length);
  const answers = await insist(
    s,
    reviewMessages(snippets, manuals),
    jsonSchemaOf(shape),
    5000,
    reading(shape),
  );
  const mended = new Map(
    snippets.flatMap((old, i) => {
      const { wrong, code } = answers[`n${i + 1}`]!;
      const source = withoutFence(code);
      // Something much shorter is a remark and not the snippet.
      return wrong.trim() && source.length > old.source.length * 0.3
        ? [[old.id, source] as const]
        : [];
    }),
  );
  return {
    ...step,
    blocks: step.blocks.map((b) => {
      const source = mended.get(b.id);
      return source !== undefined && b.type === "visual" && b.visual.type === "code"
        ? { ...b, visual: { ...b.visual, source: mendCode(b.visual.language, source) } }
        : b;
    }),
  };
};

const askedOf = ({ prompt, ...e }: Exercise): Asked | null => {
  switch (e.kind) {
    case "choice":
      return { kind: "options", prompt, options: e.data.options };
    case "order":
      return { kind: "order", prompt, options: e.data.items };
    case "match":
      return { kind: "pairs", prompt, left: e.data.left, options: e.data.right };
    case "short_answer":
      return { kind: "gap", prompt };
    default:
      return null;
  }
};
const isCheckable = (b: Block) => b.type === "practice" && askedOf(b.exercise) !== null;
const agrees = (e: Exercise, answer: { numbers: number[]; words: string }): boolean => {
  const picks = answer.numbers.map((n) => n - 1);
  switch (e.kind) {
    case "choice":
      return [...new Set(picks)].sort((a, b) => a - b).join() === e.answer.correct.join();
    case "order":
      return picks.join() === e.answer.order.join();
    case "match":
      return (
        picks.length === e.answer.pairs.length && e.answer.pairs.every(([l, r]) => picks[l] === r)
      );
    case "short_answer":
      return isAccepted(e.answer.accepted, answer.words);
    default:
      return true;
  }
};

/** Removes questions whose marked answer a second look does not reach. */
const solve = async (step: Step, s: Services): Promise<Step> => {
  const questions = step.blocks.flatMap((b) =>
    b.type === "practice" && isCheckable(b) ? [{ id: b.id, e: b.exercise }] : [],
  );
  if (questions.length === 0) return step;
  const asked = questions.map(({ e }) => askedOf(e)!);
  const shape = solveDraft(asked);
  const answers = await insist(
    s,
    solveMessages(textOf(step), asked),
    jsonSchemaOf(shape),
    2000,
    reading(shape),
  );
  const wrong = new Set(
    questions.filter(({ e }, i) => !agrees(e, answers[`n${i + 1}`]!)).map((q) => q.id),
  );
  return { ...step, blocks: step.blocks.filter((b) => !wrong.has(b.id)) };
};

const check = async (p: Project, id: Id, s: Services): Promise<Project> => {
  const written = slotOf(p, id)!;
  // Unread, a fact keeps its careful label.
  const orKeep = (claims: Claim[]) => (error: unknown) => {
    if (error instanceof GaveUp) return claims;
    throw error;
  };
  const read = await judge(p, written.step.claims, s).catch(orKeep(written.step.claims));
  const claims = await prove(p, id, read, s).catch(orKeep(read));
  const judged = { ...written.step, claims };
  const reviewed = await review(p, judged, s).catch((error: unknown) => {
    if (error instanceof GaveUp) return judged;
    throw error;
  });
  const step = await solve(reviewed, s);
  return used(
    withWritten(p, id, { ...written, step, judged: true }),
    JUDGE_VERSION,
    ...(claims === read ? [] : [PROOF_VERSION]),
    ...(reviewed === judged ? [] : [REVIEW_VERSION]),
    SOLVE_VERSION,
  );
};

const nextDrawing = ({ later = [] }: Written): Pick<Written, "drawing" | "later"> => ({
  drawing: later[0] ?? null,
  later: later.slice(1),
});

const drawIt = async (p: Project, id: Id, s: Services): Promise<Project> => {
  const written = slotOf(p, id)!;
  const { step, drawing } = written;
  const { type, shows, after } = drawing!;
  const Answer = z.strictObject({
    visual: type === "sketch" ? Sketch : type === "cells" ? Cells : Visual,
    caption: z.string().max(400),
    altText: z.string().min(1).max(800),
  });
  const block = await insist(
    s,
    drawMessages(
      type,
      shows,
      { title: step.title, goal: step.goal, text: textOf(step) },
      languageName(p.request.language),
    ),
    drawingSchema(type),
    2500,
    reading(Answer, ({ visual, caption, altText }) => {
      if (visual.type !== type) return [`the drawing must have the type ${type}`];
      if (visual.type === "sketch" || visual.type === "cells")
        return [
          ...sketchProblems(sketchOf(visual)),
          ...(namesColour(`${caption} ${altText}`)
            ? ["caption or altText names a colour. Name the thing by its label instead"]
            : []),
        ];
      if ((visual.type === "concept_map" || visual.type === "flow") && isInPieces(visual))
        return ["some boxes are not connected to the others. Connect them all, or leave them out"];
      if (visual.type === "formula") return formulaProblems(visual.tex);
      if (visual.type === "music" && !/^X:.*\n(?:[A-Z]:.*\n)*K:.+\n.*[A-Ga-g]/.test(visual.abc))
        return ["abc must begin with the lines X:, M:, L:, Q: and K:, and then the notes"];
      // Models that cannot draw like to write a program that would.
      const paints = /matplotlib|pyplot|turtle|tkinter|graphviz/;
      return visual.type === "code" &&
        (/\bdrawing\b/i.test(visual.source) ||
          (paints.test(visual.source) && !paints.test(textOf(step))))
        ? ["show the code that the step teaches, not code about a picture"]
        : [];
    }),
  ).catch((error: unknown) => {
    if (type === "formula" && error instanceof GaveUp) return null;
    throw error;
  });
  // There was no formula in it, but there is still something to show.
  if (!block) {
    const boxes = (b: Block) => b.type === "visual" && isBoxes(b.visual.type);
    if (step.blocks.some(boxes) || written.later?.some((d) => isBoxes(d.type)))
      return withWritten(p, id, { ...written, ...nextDrawing(written) });
    const instead: Drawing = { ...drawing!, type: "concept_map" };
    return drawIt(withWritten(p, id, { ...written, drawing: instead }), id, s);
  }
  // Pixels drawn as circles: it wanted a grid.
  const { visual: made } = block;
  if (made.type === "sketch") {
    const named = [...made.areas, ...made.circles, ...made.lines, ...made.points];
    if (named.filter((x) => isAboutCells(x.label)).length > 1)
      return drawIt(
        withWritten(p, id, { ...written, drawing: { ...drawing!, type: "cells" } }),
        id,
        s,
      );
  }
  const visual =
    block.visual.type === "sketch" || block.visual.type === "cells"
      ? drawSketch(sketchOf(block.visual))
      : block.visual;
  return used(
    withWritten(p, id, {
      ...written,
      step: insertDrawing(step, { id: newId(), type: "visual", ...block, visual }, after),
      ...nextDrawing(written),
    }),
    DRAW_VERSION,
  );
};

/**
 * Does one job and returns the project with its result. A model's mistakes are part of the
 * result. It throws only when the job could not be done at all, such as when the model is gone.
 */
export const runJob = async (p: Project, job: Job, s: Services): Promise<Project> => {
  const next = await doJob(p, job, s);
  return "step" in job && next.wishes[job.step]?.auto && draftReady(next, job.step)
    ? keepDraft(next, job.step)
    : next;
};
const doJob = async (p: Project, job: Job, s: Services): Promise<Project> => {
  try {
    switch (job.kind) {
      case "scope": {
        const { risk, subject, ...scope } = await insist(
          s,
          scopeMessages(p.request),
          jsonSchemaOf(ScopeDraft),
          1500,
          reading(ScopeDraft, (x) =>
            planInEnglish(p, [x.title, x.summary, ...x.outcomes], SUBJECTS[x.subject]),
          ),
        );
        if (risk === "refuse") return noteProblem(p, "refused", "");
        const queries = [...new Set(scope.queries)];
        const planned = used(
          {
            ...p,
            scope: {
              ...scope,
              subject: SUBJECTS[subject],
              queries,
              care: risk === "care",
            },
          },
          SCOPE_VERSION,
        );
        return settleName(planned, s);
      }
      case "search": {
        let { pages, answered, reason } = await collect(p, job.query, s);
        const searched = [...p.searched, job.query];
        const last = p.scope!.queries.every((q) => searched.includes(q));
        // Small models misspell what they want to look up. The learner knows the name of the topic.
        if (last && Object.keys(pages).length < FEW_PAGES) {
          const more = await collect({ ...p, pages }, p.request.topic, s, true);
          pages = more.pages;
          answered ||= more.answered;
          reason ||= more.reason;
        }
        if (last && !answered && Object.keys(pages).length === 0)
          return noteProblem(p, "offline", reason);
        return { ...p, pages, searched };
      }
      case "stages": {
        const { stages } = await insist(
          s,
          stagesMessages(p),
          jsonSchemaOf(StagesDraft),
          1500,
          reading(StagesDraft, (x) =>
            planInEnglish(
              p,
              x.stages.flatMap((y) => [y.title, y.goal]),
            ),
          ),
        );
        return used(
          { ...p, stages: stages.map((x) => ({ id: newId(), ...x, steps: null })) },
          STAGES_VERSION,
        );
      }
      case "steps":
        return await planSteps(p, job.stage, s);
      case "extend":
        return await planMore(p, s);
      case "write":
      case "improve":
        return await write(p, job.step, s);
      case "check":
        return await check(p, job.step, s);
      case "draw":
        return await drawIt(p, job.step, s);
    }
  } catch (error) {
    if (!(error instanceof GaveUp)) throw error;
    // A step without a drawing is still a step, and an unread claim keeps its careful label.
    if (job.kind === "draw") {
      const w = slotOf(p, job.step)!;
      return withWritten(p, job.step, { ...w, ...nextDrawing(w) });
    }
    if (job.kind === "check") {
      const w = slotOf(p, job.step)!;
      // Nobody could check the questions, so none is shown.
      const blocks = w.step.blocks.filter((b) => !isCheckable(b));
      return withWritten(p, job.step, { ...w, step: { ...w.step, blocks }, judged: true });
    }
    if (job.kind === "improve")
      return {
        ...p,
        wishes: { ...p.wishes, [job.step]: { ...p.wishes[job.step]!, failed: error.message } },
      };
    if (job.kind === "extend") return { ...p, addition: { ...p.addition!, failed: error.message } };
    if (job.kind === "write") return { ...p, failed: { ...p.failed, [job.step]: error.message } };
    return noteProblem(p, "failed", error.message);
  }
};

/** The learner wants another attempt at whatever went wrong. */
export const tryAgain = (p: Project): Project => {
  const offline = p.trouble?.kind === "offline";
  return { ...p, trouble: null, failed: {}, ...(offline ? { searched: [] } : {}) };
};

/** The part that is ready, as a real roadmap: learning starts while the rest is being written. */
export const contentOf = async (p: Project, appVersion: string): Promise<Content | null> => {
  const steps = plannedSteps(p).filter((s) => isReady(p, s.id));
  if (!p.scope || steps.length === 0) return null;
  const objects = Object.fromEntries(steps.map((s) => [s.id, p.written[s.id]!.step]));
  const cited = new Set(Object.values(objects).flatMap((s) => [...sourcesUsedBy(s)]));
  const { title, summary, outcomes, assumedKnowledge, subject } = p.scope;
  return seal(
    {
      formatVersion: 1,
      id: p.id,
      title,
      summary,
      language: p.request.language,
      level: p.request.level,
      outcomes,
      assumedKnowledge,
      estimatedHours: Math.max(1, Math.round(steps.reduce((n, s) => n + s.minutes, 0) / 60)),
      category: subject,
      tags: [{ label: p.request.topic.slice(0, 80) }],
      stages: (p.stages ?? [])
        .map((s) => ({
          id: s.id,
          title: s.title,
          stepIds: (s.steps ?? []).map((x) => x.id).filter((id) => objects[id]),
        }))
        .filter((s) => s.stepIds.length > 0),
      links: steps.flatMap((s) =>
        s.needs
          .filter((n) => objects[n])
          .map((from) => ({ from, to: s.id, kind: "requires" as const })),
      ),
      madeWith: { appVersion, model: p.model, provider: "local", date: p.created },
      licence: "CC-BY-SA-4.0",
    },
    objects,
    Object.fromEntries([...cited].map((id) => [id, p.pages[id]!.source])),
  );
};
