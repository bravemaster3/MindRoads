import {
  contentInto,
  compareExplanation,
  explainWord,
  findTerms,
  hasTerms,
  newTerms,
  type Terms,
  type Comparison,
  type WordAnswer,
  convertSnippet,
  missingIn,
  newTranslation,
  nextBatch,
  outlineOf,
  outlineOfProject,
  projectInto,
  stepInto,
  termsOf,
  textsOfOutline,
  textsOfStep,
  translateTexts,
  type Project,
  type Services,
  type Snippet,
  type Translation,
  type Wanted,
} from "@mindroads/engine";
import type { Content, Id, Step } from "@mindroads/format";
import {
  createTranslator,
  hasCatalogue,
  lessonTexts,
  translatorWith,
  type Translator,
} from "@mindroads/i18n";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { documents } from "../host.ts";
import { useT } from "../i18n.tsx";
import { CODE_LANGUAGES } from "./languages.ts";
import { hasModel } from "./models.ts";

/**
 * What stands beside a roadmap and never in it: the same texts in another language, and the same
 * snippets in another programming language. They are made on this computer when somebody asks.
 */
interface CodeBook {
  version: 1;
  roadmap: Id;
  /** By snippet and language. The source is empty when that language cannot do it. */
  made: Record<string, { visual: { type: "code" } & Snippet; note: string; model?: string }>;
  /** By snippet: the language that the learner looks at. */
  shown: Record<string, string>;
}
export interface CodeWish {
  roadmap: Id;
  snippet: Snippet;
  to: string;
  shows: string;
  about: string;
  /** Of the note. */
  language: string;
}
/** A word that the model is asked about, in its sentence. */
export interface WordWish {
  roadmap: Id;
  word: string;
  sentence: string;
  from: string;
  to: string;
  about: string;
}
/** What the model said about words that somebody asked for. */
interface WordBook {
  version: 1;
  roadmap: Id;
  from: string;
  to: string;
  made: Record<string, WordAnswer & { model: string }>;
}
/** An explanation in own words, to be compared. It is never kept: closing the app forgets it. */
export interface TellWish {
  roadmap: Id;
  block: Id;
  prompt: string;
  points: string[];
  text: string;
  lesson: string;
  language: string;
}
interface Asides {
  told: TellWish[];
  /** The last answer for each question. Null when the model did not manage. */
  heard: Record<Id, { text: string; result: Comparison | null; model: string }>;
  /** By roadmap and language. */
  layers: Record<string, Translation>;
  /** The language that a roadmap is read in, where it is not its own. */
  reading: Record<Id, string>;
  /** The language that a click on a word shows, in every roadmap. Null when a click does nothing. */
  clickIn: string | null;
  /** By roadmap, language of the lessons and language of the terms. */
  terms: Record<string, Terms>;
  code: Record<Id, CodeBook>;
  /** By roadmap, language of the lessons and language of the reader. */
  words: Record<string, WordBook>;
  asked: WordWish[];
  /** Words that the model did not manage. */
  unknown: string[];
  wishes: CodeWish[];
  /** Wishes that the model did not manage, by snippet and language. */
  failed: string[];
}

const LAYER = "translation";
/** The words around the lessons are kept like a roadmap, once for each language. */
const WORDS = "words";
/** Words that were made with other explanations are made again. */
const WORDS_VERSION = "words/2";
const wordsIn = (language: string): Translation => {
  const made = state.layers[keyOf(WORDS, language)];
  return made?.prompt === WORDS_VERSION
    ? made
    : { ...newTranslation(WORDS, language), prompt: WORDS_VERSION };
};
const CODE = "snippets";
const TERMS = "terms";
const READING = "mindroads.reading";
const WORD_BOOK = "words";
const CLICK_IN = "mindroads.click";
/** Before 2026-12-29 the words stood in brackets, in a language for each roadmap. */
const TERMS_IN = "mindroads.terms";
const readChoice = (key: string): Record<Id, string> => {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
    if (typeof value === "object" && value !== null)
      return Object.fromEntries(
        Object.entries(value).filter((x): x is [string, string] => typeof x[1] === "string"),
      );
  } catch {
    // Then everything is shown in its own language.
  }
  return {};
};
const readClickIn = (): string | null => {
  try {
    const now = localStorage.getItem(CLICK_IN);
    return (now ?? Object.values(readChoice(TERMS_IN))[0]) || null;
  } catch {
    return null;
  }
};
let state: Asides = {
  layers: {},
  reading: readChoice(READING),
  clickIn: readClickIn(),
  terms: {},
  code: {},
  words: {},
  asked: [],
  told: [],
  heard: {},
  unknown: [],
  wishes: [],
  failed: [],
};
const listeners = new Set<() => void>();
const change = (next: Partial<Asides>) => {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
};
export const useAsides = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );

const keyOf = (roadmap: Id, language: string) => `${roadmap} ${language}`;
const termsKey = (roadmap: Id, from: string, to: string) => `${roadmap} ${from} ${to}`;
export const snippetKey = ({ language, source }: Snippet) => `${language}\n${source}`;
const madeKey = (snippet: Snippet, to: string) => `${to}\n${snippetKey(snippet)}`;

export const loadAsides = async () => {
  const read = async <T extends { version: 1; roadmap: Id }>(kind: string) =>
    (await documents.list(kind)).flatMap((text): T[] => {
      try {
        const value = JSON.parse(text) as T;
        return value.version === 1 ? [value] : [];
      } catch {
        return [];
      }
    });
  const [layers, code, terms, words] = await Promise.all([
    read<Translation>(LAYER),
    read<CodeBook>(CODE),
    read<Terms>(TERMS),
    read<WordBook>(WORD_BOOK),
  ]);
  change({
    words: Object.fromEntries(words.map((x) => [termsKey(x.roadmap, x.from, x.to), x])),
    terms: Object.fromEntries(terms.map((x) => [termsKey(x.roadmap, x.from, x.to), x])),
    layers: Object.fromEntries(layers.map((t) => [keyOf(t.roadmap, t.language), t])),
    code: Object.fromEntries(code.map((c) => [c.roadmap, c])),
  });
};
export const removeAsides = async (roadmap: Id) => {
  const mine = Object.values(state.layers).filter((t) => t.roadmap === roadmap);
  const terms = Object.entries(state.terms).filter(([, x]) => x.roadmap === roadmap);
  const words = Object.entries(state.words).filter(([, x]) => x.roadmap === roadmap);
  const { [roadmap]: _, ...code } = state.code;
  change({
    terms: Object.fromEntries(Object.entries(state.terms).filter(([, x]) => x.roadmap !== roadmap)),
    layers: Object.fromEntries(
      Object.entries(state.layers).filter(([, t]) => t.roadmap !== roadmap),
    ),
    code,
    wishes: state.wishes.filter((w) => w.roadmap !== roadmap),
    asked: state.asked.filter((w) => w.roadmap !== roadmap),
    words: Object.fromEntries(Object.entries(state.words).filter(([, x]) => x.roadmap !== roadmap)),
  });
  choose(roadmap, null);
  await Promise.all([
    ...mine.map((t) => documents.remove(LAYER, keyOf(t.roadmap, t.language))),
    ...terms.map(([key]) => documents.remove(TERMS, key)),
    ...words.map(([key]) => documents.remove(WORD_BOOK, key)),
    documents.remove(CODE, roadmap),
  ]);
};
const keepLayer = async (t: Translation) => {
  const key = keyOf(t.roadmap, t.language);
  change({ layers: { ...state.layers, [key]: t } });
  await documents.put(LAYER, key, JSON.stringify(t));
};
const bookOf = (roadmap: Id): CodeBook =>
  state.code[roadmap] ?? { version: 1, roadmap, made: {}, shown: {} };
const keepBook = async (book: CodeBook) => {
  change({ code: { ...state.code, [book.roadmap]: book } });
  await documents.put(CODE, book.roadmap, JSON.stringify(book));
};

const chosen = (key: string, before: Record<Id, string>, roadmap: Id, language: string | null) => {
  const { [roadmap]: _, ...others } = before;
  const now = language ? { ...others, [roadmap]: language } : others;
  try {
    localStorage.setItem(key, JSON.stringify(now));
  } catch {
    // It then lasts until the window closes.
  }
  return now;
};
/** Null is the language of the roadmap itself. */
export const choose = (roadmap: Id, language: string | null) =>
  change({ reading: chosen(READING, state.reading, roadmap, language) });
/** With null a click does nothing. */
export const chooseClickIn = (language: string | null) => {
  change({ clickIn: language, asked: [] });
  try {
    localStorage.setItem(CLICK_IN, language ?? "");
  } catch {
    // It then lasts until the window closes.
  }
};
const keepTerms = async (x: Terms) => {
  const key = termsKey(x.roadmap, x.from, x.to);
  change({ terms: { ...state.terms, [key]: x } });
  await documents.put(TERMS, key, JSON.stringify(x));
};
/** What the model could not translate is tried once more. */
export const retryKept = async (roadmap: Id) => {
  const layer = layerOf(state, roadmap);
  if (layer) await keepLayer({ ...layer, kept: [] });
  const words = wordsIn(state.reading[roadmap] ?? "");
  if (words.kept.length > 0) await keepLayer({ ...words, kept: [] });
};

/** What the learner looks at, so that this is translated first. */
interface Focus {
  content: Content | undefined;
  project: Project | undefined;
  steps: Id[];
}
let focus: Focus | null = null;
export const lookAt = (next: Focus) => {
  focus = next;
};
/** For a program that works through everything that is asked for, one piece at a time. */
export interface Piece {
  roadmap: Id;
  kind: "texts" | "terms" | "code" | "word" | "tell" | "sort";
  /** Texts that are there already, of all that belong to this part. */
  done: number;
  total: number;
  /** The model of the roadmap, if it was made here. */
  model: string | undefined;
  /** Runs it, and returns what keeps the result. */
  run: (services: Services, model: string) => Promise<() => Promise<void>>;
}

const codePiece = (wish: CodeWish, project: Project | undefined): Piece => ({
  roadmap: wish.roadmap,
  kind: "code",
  done: 0,
  total: 1,
  model: project?.model,
  run: async (services, model) => {
    const made = await convertSnippet(
      {
        ...wish,
        from: CODE_LANGUAGES[wish.snippet.language] ?? wish.snippet.language,
        to: CODE_LANGUAGES[wish.to] ?? wish.to,
        toKey: wish.to,
      },
      services,
    );
    return async () => {
      const key = madeKey(wish.snippet, wish.to);
      const wishes = state.wishes.filter((w) => w !== wish);
      if (!made) return change({ wishes, failed: [...state.failed, key] });
      change({ wishes });
      const book = bookOf(wish.roadmap);
      await keepBook({
        ...book,
        made: {
          ...book.made,
          [key]: {
            visual: { type: "code", language: wish.to, source: made.source },
            note: made.note,
            model,
          },
        },
        shown: { ...book.shown, [snippetKey(wish.snippet)]: wish.to },
      });
    };
  },
});

interface Part {
  of: "map" | "words" | Step;
  layer: Translation;
  wantedOf: () => Wanted;
}
/** Short words mean many things. Without this, "Take care" became a wish for good health. */
const AROUND_LESSONS = `none. These are the headings, buttons and short messages around every lesson of a learning app. What some of them mean here:
- Worked example: heading above a problem whose solution is written out step by step. Use the word of school books.
- Take care: heading above a warning.
- Drawing: a picture is being made at this moment.
- Right, That is right: the answer is correct. Not yet: the answer is not correct so far.
- I had it: my own answer was right.
- goes with: stands between two things that belong together.
- Fact: a statement in the lesson, with a number.
- Check: the button that marks an answer.
- Before: the lesson before this one. Meanwhile: a lesson to read while the next one is being written.
- Fret: on the neck of a guitar.
- Sure, Fairly sure, Guessing: how certain the learner is of an answer.
- Station: a stop on the map, which is filled when a lesson is finished.
- After this you can: heading above a list of what the learner will be able to do`;
/** The parts of the open page that are not translated yet: the map first, then the lessons. */
const textsLeft = (
  { content, steps }: Focus,
  project: Project | undefined,
  ready: Content | undefined,
) => {
  const now = ready ?? content;
  const roadmap = project?.id ?? now?.roadmap.id;
  if (!roadmap) return null;
  const from = project?.request.language ?? now!.roadmap.language;
  const chosen = state.reading[roadmap];
  const language = chosen ?? from;
  const layer = layerOf(state, roadmap) ?? newTranslation(roadmap, language);
  // The plan has steps that are not written yet.
  const outline = project ? outlineOfProject(project) : outlineOf(now!);
  const map: Part = {
    of: "map",
    layer,
    wantedOf: () =>
      new Map([...textsOfOutline(outline), ...(now ? textsOfOutline(outlineOf(now)) : [])]),
  };
  // A lesson in its own language needs only the words around it.
  const words: Part = {
    of: "words",
    layer: wordsIn(language),
    wantedOf: () => new Map(lessonTexts(language).map((text) => [text, text.length * 2 + 20])),
  };
  const lessons = steps.flatMap((id): Part[] => {
    const step = now?.steps[id];
    return step ? [{ of: step, layer, wantedOf: () => textsOfStep(step) }] : [];
  });
  const left = (chosen ? [map, words, ...lessons] : [words]).flatMap(({ of, layer, wantedOf }) => {
    const wanted = wantedOf();
    const missing = missingIn(layer, wanted);
    return missing.size > 0 ? [{ of, layer, wanted, missing }] : [];
  });
  return { roadmap, language, chosen: chosen !== undefined, outline, from, left, now };
};
const textPiece = (...[focus, project, ready]: Parameters<typeof textsLeft>): Piece | null => {
  const texts = textsLeft(focus, project, ready);
  const next = texts?.left[0];
  if (!texts || !next) return null;
  const { roadmap, language, outline, from, now } = texts;
  const { of, layer, wanted, missing } = next;
  const words = of === "words";
  return {
    roadmap,
    kind: "texts",
    done: wanted.size - missing.size,
    total: wanted.size,
    model: project?.model,
    run: async (services, model) => {
      const result = await translateTexts(
        {
          from: words ? "en" : from,
          to: language,
          about: words
            ? AROUND_LESSONS
            : [outline.title, typeof of === "string" ? "" : of.title].filter(Boolean).join(", "),
          teachesLanguage:
            !words && (project?.scope?.subject ?? now?.roadmap.category) === "language",
          texts: nextBatch(missing),
          terms: words ? {} : termsOf(outline, layer),
        },
        services,
      );
      return () => {
        const latest = words
          ? wordsIn(language)
          : (state.layers[keyOf(roadmap, language)] ?? layer);
        return keepLayer({
          ...latest,
          model,
          texts: { ...latest.texts, ...result.texts },
          kept: [...latest.kept, ...result.kept],
        });
      };
    },
  };
};
const baseOf = (language: string) => new Intl.Locale(language).language;
/** The open lessons that have no words in the other language yet, as they are read. */
const termsLeft = (
  { content, steps }: Focus,
  project: Project | undefined,
  ready: Content | undefined,
) => {
  const now = ready ?? content;
  const roadmap = project?.id ?? now?.roadmap.id;
  const to = state.clickIn;
  // Without a model a click still finds the dictionaries.
  if (!now || !roadmap || !to || !hasModel()) return null;
  const from = state.reading[roadmap] ?? project?.request.language ?? now.roadmap.language;
  if (baseOf(from) === baseOf(to)) return null;
  const layer = layerOf(state, roadmap);
  const made = state.terms[termsKey(roadmap, from, to)];
  const left = steps.flatMap((id) => {
    const step = now.steps[id];
    const read = step && (state.reading[roadmap] ? layer && stepInto(step, layer) : step);
    return read && !hasTerms(made, read) ? [read] : [];
  });
  return left.length > 0 ? { roadmap, from, to, left, title: now.roadmap.title } : null;
};
const termsPiece = (...[focus, project, ready]: Parameters<typeof termsLeft>): Piece | null => {
  const found = termsLeft(focus, project, ready);
  if (!found) return null;
  const { roadmap, from, to, title } = found;
  const step = found.left[0]!;
  const latest = () => state.terms[termsKey(roadmap, from, to)] ?? newTerms(roadmap, from, to);
  return {
    roadmap,
    kind: "terms",
    done: 0,
    total: 1,
    model: project?.model,
    run: async (services, model) => {
      const about = `${title}, ${step.title}`;
      const result = await findTerms({ step, from, to, about, known: [] }, services);
      return () => {
        const now = latest();
        return keepTerms({ ...now, steps: { ...now.steps, [step.id]: { ...result, model } } });
      };
    },
  };
};
/** With a number, so that answers to an older question are asked again. */
const wordKey = (x: Pick<WordWish, "word" | "sentence">) =>
  `2 ${x.word.toLowerCase()}\n${x.sentence}`;
const wishKey = (x: WordWish) => `${termsKey(x.roadmap, x.from, x.to)}\n${wordKey(x)}`;
const wordPiece = (wish: WordWish, project: Project | undefined): Piece => ({
  roadmap: wish.roadmap,
  kind: "word",
  done: 0,
  total: 1,
  model: project?.model,
  run: async (services, model) => {
    const answer = await explainWord(wish, services);
    return async () => {
      const asked = state.asked.filter((x) => x !== wish);
      if (!answer) return change({ asked, unknown: [...state.unknown, wishKey(wish)] });
      const { roadmap, from, to } = wish;
      const key = termsKey(roadmap, from, to);
      const book = state.words[key] ?? { version: 1 as const, roadmap, from, to, made: {} };
      const next = { ...book, made: { ...book.made, [wordKey(wish)]: { ...answer, model } } };
      change({ asked, words: { ...state.words, [key]: next } });
      await documents.put(WORD_BOOK, key, JSON.stringify(next));
    };
  },
});
const tellPiece = (wish: TellWish, project: Project | undefined): Piece => ({
  roadmap: wish.roadmap,
  kind: "tell",
  done: 0,
  total: 1,
  model: project?.model,
  run: async (services, model) => {
    const result = await compareExplanation(wish, services);
    return () => {
      const told = state.told.filter((x) => x !== wish);
      const heard = { ...state.heard, [wish.block]: { text: wish.text, result, model } };
      change({ told, heard });
      return Promise.resolve();
    };
  },
});
export const askToCompare = (wish: TellWish) =>
  change({ told: [wish, ...state.told.filter((x) => x.block !== wish.block)] });
export const dropTold = (block: Id) =>
  change({ told: state.told.filter((x) => x.block !== block) });
export const askWord = (wish: WordWish) => {
  const key = wishKey(wish);
  if (state.asked.some((x) => wishKey(x) === key)) return;
  // The last one is what the reader looks at now.
  change({ asked: [wish, ...state.asked], unknown: state.unknown.filter((x) => x !== key) });
};
export const dropWord = (wish: WordWish) =>
  change({ asked: state.asked.filter((x) => wishKey(x) !== wishKey(wish)) });
/** What is known on this computer about a word in its sentence. */
export const wordOf = (
  { terms, words, asked, unknown }: Asides,
  wish: WordWish,
  /** The expressions that the word is a part of, the longest first. */
  around: readonly string[],
  step: Id | undefined,
) => {
  const key = termsKey(wish.roadmap, wish.from, wish.to);
  const lesson = step ? terms[key]?.steps[step] : undefined;
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const preparedFor = (words: readonly string[]) => {
    const term = words
      .map((x) => lesson?.terms.find(([y]) => same(x, y)))
      .find((x) => x !== undefined);
    return term && { expression: term[0], word: term[1], model: lesson!.model };
  };
  const made = words[key]?.made[wordKey(wish)];
  return {
    said: made,
    prepared: preparedFor([wish.word]),
    together: preparedFor(around),
    waits: asked.some((x) => wishKey(x) === wishKey(wish)),
    failed: unknown.includes(wishKey(wish)),
  };
};
/** What is asked for beside the lessons, in the order in which it is made. */
export const waitingPieces = (
  { wishes, asked, told }: Asides,
  projects: readonly Project[],
  contents: Readonly<Record<Id, Content>>,
) => {
  const project = projects.find((p) => p.id === focus?.project?.id);
  const texts = focus && textsLeft(focus, project, project && contents[project.id]);
  const terms = focus && termsLeft(focus, project, project && contents[project.id]);
  return {
    wishes,
    asked,
    told,
    terms: terms && { roadmap: terms.roadmap, language: terms.to, parts: terms.left },
    texts: texts?.left.length
      ? {
          roadmap: texts.roadmap,
          language: texts.language,
          chosen: texts.chosen,
          parts: texts.left.map((x) => x.of),
        }
      : null,
  };
};
export const isFirst = (wish: CodeWish) => state.wishes[0] === wish;
export const dropCode = (wish: CodeWish) =>
  change({ wishes: state.wishes.filter((w) => w !== wish) });

/** Somebody sits and waits for these, so they go before the lessons that are being written. */
export const nextPiece = (
  projects: readonly Project[],
  contents: Readonly<Record<Id, Content>>,
): Piece | null => {
  const projectOf = (id: Id | undefined) => projects.find((p) => p.id === id);
  const [word] = state.asked;
  // One word takes a few seconds, and somebody has a finger on it.
  if (word) return wordPiece(word, projectOf(word.roadmap));
  const [told] = state.told;
  if (told) return tellPiece(told, projectOf(told.roadmap));
  const [wish] = state.wishes;
  if (wish) return codePiece(wish, projectOf(wish.roadmap));
  if (!focus) return null;
  const project = projectOf(focus.project?.id);
  const page = [focus, project, project && contents[project.id]] as const;
  return textPiece(...page) ?? termsPiece(...page);
};

const layerOf = ({ layers, reading }: Pick<Asides, "layers" | "reading">, roadmap: Id) =>
  layers[keyOf(roadmap, reading[roadmap] ?? "")];

/** Everything about the language of one roadmap that a screen needs. */
export const useReading = (roadmap: Id) => {
  const { layers, reading } = useAsides();
  const layer = layerOf({ layers, reading }, roadmap);
  return useMemo(
    () => ({
      language: reading[roadmap] ?? null,
      layer,
      /** All names on the map are there. The first of them come long before the last. */
      whole: (c: Content | null, p: Project | undefined) =>
        layer !== undefined &&
        (!c || missingIn(layer, textsOfOutline(outlineOf(c))).size === 0) &&
        (!p || missingIn(layer, textsOfOutline(outlineOfProject(p))).size === 0),
      /** Texts that the model did not manage, on the map, in the lessons and around them. */
      kept:
        (layer?.kept.length ?? 0) +
        (layers[keyOf(WORDS, reading[roadmap] ?? "")]?.kept.length ?? 0),
      /** Languages that something was translated into already. */
      known: Object.values(layers)
        .filter((t) => t.roadmap === roadmap)
        .map((t) => t.language),
      content: (c: Content) => (layer ? contentInto(c, layer) : c),
      project: (p: Project) => (layer ? projectInto(p, layer) : p),
      step: (s: Step) => (layer ? stepInto(s, layer) : null),
    }),
    [layers, reading, layer, roadmap],
  );
};
/**
 * What a lesson and its map speak with: the language they are read in, and not that of the app.
 * Until those words are there, the app's own stand in for them.
 */
export const useWords = (roadmap: Id, own: string): Translator => {
  const app = useT();
  const { layers, reading } = useAsides();
  const language = reading[roadmap] ?? own;
  const texts = layers[keyOf(WORDS, language)]?.texts;
  return useMemo(() => {
    // The region of the reader, such as for dates and numbers, stays when the language is the same.
    if (new Intl.Locale(language).language === new Intl.Locale(app.locale).language) return app;
    return hasCatalogue(language)
      ? createTranslator(language)
      : translatorWith(language, texts ?? {}, app);
  }, [app, language, texts]);
};
/** The language of a lesson as it is read now, and the one that a click on a word shows. */
export const useClickIn = (roadmap: Id, own: string) => {
  const { reading, clickIn } = useAsides();
  const from = reading[roadmap] ?? own;
  // Somebody who reads in that language already has the words.
  return { from, to: clickIn && baseOf(clickIn) !== baseOf(from) ? clickIn : null, clickIn };
};
/** The same for a list of projects, and for the title of any roadmap. */
export const useProjectNames = () => {
  const { layers, reading } = useAsides();
  return useCallback(
    (p: Project) => {
      const layer = layerOf({ layers, reading }, p.id);
      return layer ? projectInto(p, layer) : p;
    },
    [layers, reading],
  );
};
/** A step in the language that its roadmap is read in, or as it is. */
export const useStepIn = () => {
  const { layers, reading } = useAsides();
  return useCallback(
    (roadmap: Id, step: Step) => {
      const layer = layerOf({ layers, reading }, roadmap);
      const other = layer && stepInto(step, layer);
      return { step: other ?? step, language: other ? reading[roadmap]! : null };
    },
    [layers, reading],
  );
};
/** The names of all roadmaps, each in the language it is read in. */
export const useNames = (contents: readonly Content[]) => {
  const { layers, reading } = useAsides();
  return useMemo(
    () =>
      contents.map((c) => {
        const layer = layerOf({ layers, reading }, c.roadmap.id);
        return layer ? contentInto(c, layer) : c;
      }),
    [contents, layers, reading],
  );
};

export const codeOf = ({ code, wishes, failed }: Asides, roadmap: Id, snippet: Snippet) => {
  const book = code[roadmap];
  const to = book?.shown[snippetKey(snippet)];
  const wish = wishes.find(
    (w) => w.roadmap === roadmap && snippetKey(w.snippet) === snippetKey(snippet),
  );
  return {
    to,
    made: to ? book?.made[madeKey(snippet, to)] : undefined,
    waiting: wish?.to,
    failed: Object.keys(CODE_LANGUAGES).filter((l) => failed.includes(madeKey(snippet, l))),
  };
};
/** Shows a snippet in another language, or in its own. Returns true when it has to be made first. */
export const chooseCode = (wish: Omit<CodeWish, "to">, to: string | null): boolean => {
  const { roadmap, snippet } = wish;
  const key = snippetKey(snippet);
  const book = bookOf(roadmap);
  const wishes = state.wishes.filter((w) => w.roadmap !== roadmap || snippetKey(w.snippet) !== key);
  const failed = state.failed.filter((x) => !x.endsWith(`\n${key}`));
  const { [key]: _, ...others } = book.shown;
  if (!to || book.made[madeKey(snippet, to)]) {
    change({ wishes, failed });
    void keepBook({ ...book, shown: to ? { ...others, [key]: to } : others });
    return false;
  }
  change({ failed, wishes: [...wishes, { ...wish, to }] });
  return true;
};
