import {
  contentInto,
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
import { useMemo, useSyncExternalStore } from "react";
import { documents } from "../host.ts";
import { CODE_LANGUAGES } from "./languages.ts";

/**
 * What stands beside a roadmap and never in it: the same texts in another language, and the same
 * snippets in another programming language. They are made on this computer when somebody asks.
 */
interface CodeBook {
  version: 1;
  roadmap: Id;
  /** By snippet and language. The source is empty when that language cannot do it. */
  made: Record<string, { visual: { type: "code" } & Snippet; note: string }>;
  /** By snippet: the language that the learner looks at. */
  shown: Record<string, string>;
}
interface CodeWish {
  roadmap: Id;
  snippet: Snippet;
  to: string;
  shows: string;
  about: string;
  /** Of the note. */
  language: string;
}
interface Asides {
  /** By roadmap and language. */
  layers: Record<string, Translation>;
  /** The language that a roadmap is read in, where it is not its own. */
  reading: Record<Id, string>;
  code: Record<Id, CodeBook>;
  wishes: CodeWish[];
  /** Wishes that the model did not manage, by snippet and language. */
  failed: string[];
}

const LAYER = "translation";
const CODE = "snippets";
const READING = "mindroads.reading";
const readChoice = (): Record<Id, string> => {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(READING) ?? "{}");
    if (typeof value === "object" && value !== null)
      return Object.fromEntries(
        Object.entries(value).filter((x): x is [string, string] => typeof x[1] === "string"),
      );
  } catch {
    // Then everything is shown in its own language.
  }
  return {};
};
let state: Asides = { layers: {}, reading: readChoice(), code: {}, wishes: [], failed: [] };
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
  const [layers, code] = await Promise.all([read<Translation>(LAYER), read<CodeBook>(CODE)]);
  change({
    layers: Object.fromEntries(layers.map((t) => [keyOf(t.roadmap, t.language), t])),
    code: Object.fromEntries(code.map((c) => [c.roadmap, c])),
  });
};
export const removeAsides = async (roadmap: Id) => {
  const mine = Object.values(state.layers).filter((t) => t.roadmap === roadmap);
  const { [roadmap]: _, ...code } = state.code;
  change({
    layers: Object.fromEntries(
      Object.entries(state.layers).filter(([, t]) => t.roadmap !== roadmap),
    ),
    code,
    wishes: state.wishes.filter((w) => w.roadmap !== roadmap),
  });
  choose(roadmap, null);
  await Promise.all([
    ...mine.map((t) => documents.remove(LAYER, keyOf(t.roadmap, t.language))),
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

/** Null is the language of the roadmap itself. */
export const choose = (roadmap: Id, language: string | null) => {
  const { [roadmap]: _, ...others } = state.reading;
  const reading = language ? { ...others, [roadmap]: language } : others;
  change({ reading });
  try {
    localStorage.setItem(READING, JSON.stringify(reading));
  } catch {
    // It then lasts until the window closes.
  }
};
/** What the model could not translate is tried once more. */
export const retryKept = async (roadmap: Id) => {
  const layer = layerOf(state, roadmap);
  if (layer) await keepLayer({ ...layer, kept: [] });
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
  kind: "texts" | "code";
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
  run: async (services) => {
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
          },
        },
        shown: { ...book.shown, [snippetKey(wish.snippet)]: wish.to },
      });
    };
  },
});

const textPiece = (
  { content, steps }: Focus,
  project: Project | undefined,
  ready: Content | undefined,
): Piece | null => {
  const now = ready ?? content;
  const roadmap = project?.id ?? now?.roadmap.id;
  const language = roadmap && state.reading[roadmap];
  if (!roadmap || !language) return null;
  const layer = layerOf(state, roadmap) ?? newTranslation(roadmap, language);
  // The plan has steps that are not written yet.
  const outline = project ? outlineOfProject(project) : outlineOf(now!);
  const from = project?.request.language ?? now!.roadmap.language;
  const parts: [string, () => Wanted][] = [
    [
      "",
      () => new Map([...textsOfOutline(outline), ...(now ? textsOfOutline(outlineOf(now)) : [])]),
    ],
    ...steps.flatMap((id): [string, () => Wanted][] => {
      const step = now?.steps[id];
      return step ? [[step.title, () => textsOfStep(step)]] : [];
    }),
  ];
  for (const [title, wantedOf] of parts) {
    const wanted = wantedOf();
    const missing = missingIn(layer, wanted);
    if (missing.size === 0) continue;
    return {
      roadmap,
      kind: "texts",
      done: wanted.size - missing.size,
      total: wanted.size,
      model: project?.model,
      run: async (services, model) => {
        const result = await translateTexts(
          {
            from,
            to: language,
            about: [outline.title, title].filter(Boolean).join(", "),
            teachesLanguage: (project?.scope?.subject ?? now?.roadmap.category) === "language",
            texts: nextBatch(missing),
            terms: termsOf(outline, layer),
          },
          services,
        );
        return () => {
          const latest = state.layers[keyOf(roadmap, language)] ?? layer;
          return keepLayer({
            ...latest,
            model,
            texts: { ...latest.texts, ...result.texts },
            kept: [...latest.kept, ...result.kept],
          });
        };
      },
    };
  }
  return null;
};
/** Somebody sits and waits for these, so they go before the lessons that are being written. */
export const nextPiece = (
  projects: readonly Project[],
  contents: Readonly<Record<Id, Content>>,
): Piece | null => {
  const projectOf = (id: Id | undefined) => projects.find((p) => p.id === id);
  const [wish] = state.wishes;
  if (wish) return codePiece(wish, projectOf(wish.roadmap));
  if (!focus) return null;
  const project = projectOf(focus.project?.id);
  return textPiece(focus, project, project && contents[project.id]);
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
