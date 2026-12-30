import type { Id } from "@mindroads/format";
import { OPTION, RIGHT } from "@mindroads/retrieval";
import { questionsIn } from "./exam.ts";
import type { Material } from "./materials.ts";
import { plannedSteps, type Project } from "./project.ts";

/**
 * A question of an old exam that can be asked again. Code reads it from the paper, so that the
 * question, its options and the official answer are never the words of a model.
 */
export interface PaperQuestion {
  /** Its place among all questions of the paper. */
  at: number;
  text: string;
  options: string[];
  /** The places of the right options, counting from 0. */
  right: number[];
  /** It speaks of a picture or a table, and we only have the words. */
  picture: boolean;
  /** The first question of the same case. A later one often tells the answer of an earlier one. */
  opens: number;
}

const LABEL = new RegExp(`^(${RIGHT}\\s*)?\\(?([A-Ha-h])[.):]\\s+(?=\\S)`);
/** "Answer: C", below a question. */
const ANSWER =
  /^(?:the\s+)?(?:(?:right|correct|rätt|korrekt|bonne|richtige)\s+)?(?:answer|svar|facit|réponse|solution|lösung|antwort|respuesta|risposta)(?:\s+(?:correcte|correcta|is|är))?\s*[:=]?\s*\(?([A-H])\b[).]?$/i;
/** "12. C", in a list of answers at the end. */
const KEY = /^(\d{1,3})\s*[.):-]?\s*([A-Ha-h])$/;
const KEY_TITLE =
  /^(?:answers?|answer key|key|facit|svar|rätta svar|corrigé|réponses|lösungen)\s*:?$/i;
/** What is left of a raised or lowered number, or the number of a page. */
const STRAY = /^[\d\s+-]{1,12}$/;
const ASKS = /[?:]$/;
const PICTURE = new RegExp(
  [
    String.raw`\b(?:bild|figur|diagram|graf|kurv|tabell)(?:en|er|erna|a|an|met)?\s+(?:nedan|ovan|visar|\d)`,
    String.raw`\bnedanstående\s+(?:\p{L}*bild|\p{L}*figur|diagram|kurv|tabell|ekg)`,
    String.raw`\b(?:figure|table|image|picture|diagram|graph|abbildung|tabelle|tableau|schéma)\s+(?:\d|below|above|shows|unten|ci-dessous)`,
    String.raw`\b(?:ekg|ecg|bild\p{L}*|figur\p{L}*|figure|image):\s*$`,
    String.raw`\b(?:ekg|ecg)-(?:registreringen|remsan)\s*\?`,
  ].join("|"),
  "imu",
);

const letter = (x: string) => x.toUpperCase().charCodeAt(0) - 65;
const withoutMark = (line: string) => line.replace(new RegExp(`^${RIGHT}\\s*`), "").trim();
const joined = (lines: readonly string[]) =>
  lines.reduce((all, x) => (all ? `${all}${all.endsWith("-") ? "" : " "}${x}` : x), "");

interface Parts {
  stem: string[];
  options: string[];
  right: number[];
}

/** "A) ..., B) ...": the letters say where each option begins. */
const labelled = (lines: readonly string[], fromKey: number | undefined): Parts | null => {
  const starts: number[] = [];
  let answer = fromKey;
  let end = lines.length;
  lines.forEach((line, i) => {
    const label = LABEL.exec(line);
    if (label && letter(label[2]!) === starts.length) starts.push(i);
    const said = ANSWER.exec(line);
    if (said && starts.length > 1) {
      answer ??= letter(said[1]!);
      end = Math.min(end, i);
    }
  });
  if (starts.length < 2) return null;
  const options = starts.map((from, i) =>
    joined(lines.slice(from, starts[i + 1] ?? end)).replace(LABEL, ""),
  );
  const marked = starts.flatMap((from, i) => (lines[from]!.startsWith(RIGHT) ? [i] : []));
  const right = marked.length ? marked : answer !== undefined ? [answer] : [];
  return { stem: lines.slice(0, starts[0]), options, right };
};

/** The page itself showed which lines are options. */
const shown = (lines: readonly string[]): Parts | null => {
  const from = lines.findIndex((x) => x.startsWith(OPTION) || x.startsWith(RIGHT));
  if (from < 0 || !lines.some((x) => x.startsWith(OPTION))) return null;
  const rows = lines.slice(from);
  return {
    stem: lines.slice(0, from),
    options: rows.map((x) => withoutMark(x).replace(OPTION, "").trim()),
    right: rows.flatMap((x, i) => (x.startsWith(RIGHT) ? [i] : [])),
  };
};

/** Where the options begin when nothing but the end of the question says so. */
const afterQuestion = (lines: readonly string[]) => {
  const first = lines.findIndex((x) => x.startsWith(RIGHT));
  return first < 0 ? -1 : lines.slice(0, first).findLastIndex((x) => ASKS.test(x)) + 1;
};

/** A line of options without letters. A long option goes over two lines, and only its length shows. */
const unlabelled = (all: readonly string[], usual: number, width: number): Parts | null => {
  let from = afterQuestion(all);
  if (from < 0) return null;
  // The options are questions themselves, or the question ends without a mark.
  if (from === 0 || all.length - from < usual) from = Math.max(1, all.length - usual);
  const rows = all.slice(from).map((x) => [x]);
  while (rows.length > usual && STRAY.test(rows[0]![0]!)) rows.shift();
  const firstWord = (x: string) => withoutMark(x).split(" ")[0]!;
  const capitals = /^\p{Lu}/u.test(withoutMark(rows[0]![0]!));
  while (rows.length > usual) {
    const words = rows.map((row) => firstWord(row[0]!));
    const reach = rows.map((row, i) => {
      const next = rows[i + 1]?.[0];
      if (next === undefined || next.startsWith(RIGHT)) return 0;
      // Options of one question begin alike: all with a capital, or some with the same word.
      if (capitals) return /^\p{Lu}/u.test(next) ? 0 : 1000 + row.at(-1)!.length;
      const twice = words.filter((w) => w === words[i + 1]).length > 1;
      return row.at(-1)!.length + 1 + firstWord(next).length - (twice ? 20 : 0);
    });
    const at = reach.indexOf(Math.max(...reach));
    // The next word had room on this line, so it is another option after all.
    if (reach[at]! < width * 0.75) break;
    rows[at]!.push(...rows.splice(at + 1, 1)[0]!);
  }
  return {
    stem: all.slice(0, from),
    options: rows.map((row) => withoutMark(joined(row))),
    right: rows.flatMap((row, i) => (row[0]!.startsWith(RIGHT) ? [i] : [])),
  };
};

const NUMBER =
  /^(?:(?:fråga|uppgift|question|exercise|aufgabe|frage|pregunta|domanda)\s*)?\d{1,3}\s*[.):]?\s+/i;
const plain = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();
/** A paper breaks its lines at the edge of the page. Short lines, such as a value each, stay. */
const flowing = (lines: readonly string[]) =>
  lines.reduce(
    (all, x, i) => (i === 0 ? x : `${all}${lines[i - 1]!.length >= 70 ? " " : "\n"}${x}`),
    "",
  );
/** Two questions that begin with the same words tell one story. */
const SAME_BEGINNING = 60;

/**
 * The questions with options and a known right answer. The others are left out: nobody but the
 * paper may say what is right.
 */
export const paperQuestions = (text: string): PaperQuestion[] => {
  const whole = questionsIn(text);
  const keys = new Map(
    text.split("\n").flatMap((line) => {
      const x = KEY.exec(line.trim());
      return x ? [[Number(x[1]), letter(x[2]!)] as const] : [];
    }),
  );
  const isKey = keys.size > 1 && keys.size >= whole.length / 2;
  const all = whole.map((question) =>
    question
      .split("\n")
      .map((x) => x.trim())
      .filter((x) => x && !(isKey && (KEY.test(x) || KEY_TITLE.test(x)))),
  );
  const counts = new Map<number, number>();
  for (const lines of all) {
    const from = afterQuestion(lines);
    if (from > 0) counts.set(lines.length - from, (counts.get(lines.length - from) ?? 0) + 1);
  }
  const usual = [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 0;
  const width = Math.max(0, ...all.flat().map((x) => Math.min(x.length, 110)));
  let opens = 0;
  let before = "";
  return all.flatMap((lines, at): PaperQuestion[] => {
    const parts =
      shown(lines) ??
      labelled(lines, isKey ? keys.get(at + 1) : undefined) ??
      unlabelled(lines, usual, width);
    const stem = (parts?.stem ?? lines).filter((x) => !STRAY.test(x));
    const words = flowing(stem).replace(NUMBER, "").trim();
    const beginning = plain(words).slice(0, SAME_BEGINNING);
    if (beginning.length < SAME_BEGINNING || beginning !== before) opens = at;
    before = beginning;
    if (!parts || !words) return [];
    const { options, right } = parts;
    const usable =
      options.length >= 2 &&
      options.length <= 10 &&
      options.every(Boolean) &&
      new Set(options).size === options.length &&
      right.length > 0 &&
      right.length < options.length &&
      right.every((x) => x < options.length);
    if (!usable) return [];
    const picture = PICTURE.test(words) || options.every((x) => /^[A-H]$/.test(x));
    return [{ at, text: words, options, right, picture, opens }];
  });
};

/**
 * Which question each picture belongs to, by the lines that stand around it in the paper. The
 * places are those of all questions. Null when the lines say nothing.
 */
export const homesOf = (
  text: string,
  pictures: readonly { before: readonly string[]; after: readonly string[] }[],
): (number | null)[] => {
  const signs = new RegExp(`[${RIGHT}${OPTION}]`, "g");
  const all = questionsIn(text).map((q) => plain(q.replace(signs, " ")));
  return pictures.map(({ before, after }) => {
    // Some papers show their pictures again behind the last question.
    if (/^(attached|bilaga|appendix)$/i.test(before[0] ?? "")) return null;
    const scores = all.map((q) => {
      const said = (lines: readonly string[]) =>
        lines.reduce((sum, line, i) => {
          const words = plain(line);
          // "Choose one" stands in every question, and a long line in one.
          return words.length > 3 && q.includes(words)
            ? sum + Math.min(words.length, 60) / 60 / (1 + i * 0.3)
            : sum;
        }, 0);
      return said(before) + said(after);
    });
    const best = Math.max(0, ...scores);
    return best > 0.1 && scores.indexOf(best) === scores.lastIndexOf(best)
      ? scores.indexOf(best)
      : null;
  });
};

export interface Paper {
  id: Id;
  title: string;
  url?: string;
  questions: PaperQuestion[];
  /** Also those that cannot be asked again. */
  total: number;
  /** The subject of a question, by its place. Only when the model has read the paper. */
  areas: Record<number, string>;
}
export const paperOf = (m: Material): Paper => ({
  id: m.id,
  title: m.title,
  ...(m.url ? { url: m.url } : {}),
  questions: paperQuestions(m.text),
  total: questionsIn(m.text).length,
  areas: Object.fromEntries((m.asked ?? []).map((x) => [x.at, x.area])),
});
/**
 * Some papers have their answers in a file of their own. When exactly one paper of those that were
 * added together has no answers, the list goes to its end, where a paper would have it.
 */
export const withKeys = (given: readonly Material[]): Material[] => {
  const keysIn = (m: Material) => {
    const lines = m.text.split("\n").filter((x) => x.trim() && !KEY_TITLE.test(x.trim()));
    const keys = lines.filter((x) => KEY.test(x.trim()));
    return keys.length >= 3 && keys.length >= lines.length * 0.7 ? keys : null;
  };
  const lists = given.filter((m) => keysIn(m));
  const open = given.filter((m) => !lists.includes(m) && paperQuestions(m.text).length === 0);
  const [list, paper] = [lists[0], open[0]];
  if (!list || !paper || lists.length > 1 || open.length > 1) return [...given];
  const text = `${paper.text}\n${keysIn(list)!.join("\n")}`;
  if (paperQuestions(text).length === 0) return [...given];
  return given.flatMap((m) => (m === list ? [] : m === paper ? [{ ...m, text }] : [m]));
};
/** The old exams that the learner gave when the roadmap was made. */
export const papersIn = (p: Pick<Project, "materials">): Paper[] =>
  p.materials.filter((m) => m.kind === "exam").map(paperOf);

/** Which lesson teaches what a question asks, by "paper place". */
export const lessonsFor = (p: Project): Map<string, Id> => {
  const steps = plannedSteps(p);
  const homes = new Map<string, Id>();
  for (const { text, asked } of p.exam?.points ?? []) {
    const step = steps.find((s) => s.covers?.includes(text));
    if (step) for (const x of asked) homes.set(`${x.exam} ${x.at}`, step.id);
  }
  return homes;
};
