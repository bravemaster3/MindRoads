import { VideoCard, videoIdOf } from "./video.tsx";
import {
  isAccepted,
  type Block,
  type Claim,
  type Exercise,
  type Id,
  type Source,
  type Step,
  type Visual,
} from "@mindroads/format";
import "./renderers.css";
import { Button, Notice } from "@mindroads/ui";
import {
  useEffect,
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { VisualView } from "./index.tsx";
import { Claims, InlineText, RichText } from "./inline.tsx";
import type { Say } from "./labels.ts";

export interface StepLook {
  /** The place of the step in its roadmap, counting from 1. */
  number?: number | undefined;
  dark: boolean;
  locale: string;
  say: Say;
  /** Called once per drawing, with the reason when it failed. */
  onVisual?: (id: Id, error: string | null) => void;
  /** The language of the lesson, where it is not that of the interface. */
  language?: { lang: string; dir: "ltr" | "rtl" } | undefined;
  /** Another version of a snippet, and what stands above and below it. */
  snippet?:
    | ((
        visual: Snippet,
        shows: string,
      ) => { visual: Snippet; head: ReactNode; note: ReactNode } | null)
    | undefined;
  /** Somebody who compares an explanation with its points. Without one the learner does it. */
  compare?:
    | ((question: Extract<Block, { type: "explain_back" }>) => {
        told: Told | null;
        waits: boolean;
        /** It did not work, so the learner compares. */
        failed: boolean;
        note: ReactNode;
        send: (text: string) => void;
      })
    | undefined;
}
/** What a reader of an explanation found in it. */
export interface Told {
  /** The words that it is about. */
  text: string;
  points: readonly { point: string; said: "yes" | "partly" | "no"; quote: string }[];
  mistakes: readonly { quote: string; why: string }[];
}
type Snippet = Extract<Visual, { type: "code" }>;

/** Names as people write them. What is not here is shown as it is. */
const CODE_NAMES: Readonly<Record<string, string>> = {
  js: "JavaScript",
  javascript: "JavaScript",
  ts: "TypeScript",
  typescript: "TypeScript",
  python: "Python",
  r: "R",
  sql: "SQL",
  html: "HTML",
  css: "CSS",
  json: "JSON",
  yaml: "YAML",
  toml: "TOML",
  xml: "XML",
  cpp: "C++",
  csharp: "C#",
  php: "PHP",
  sh: "Shell",
  dockerfile: "Dockerfile",
};
const codeName = (language: string) =>
  CODE_NAMES[language] ?? language.charAt(0).toUpperCase() + language.slice(1);
const inLanguage = ({ language, locale }: StepLook) => language ?? { lang: locale };

/** The first try at a question, and what it took. */
export interface Attempted {
  right: boolean;
  /** Hints that were open. */
  hints: number;
  /** The answer was open already. */
  shown: boolean;
  sure?: "guess" | "think" | "sure" | undefined;
}
/** Which help is there at this moment. The rules live outside, because this only draws. */
export type HelpRule = (now: { hints: number; opened: number; tries: number; right: boolean }) => {
  hints: number;
  answer: boolean;
};

const Reveal = ({
  label,
  onOpen,
  children,
}: {
  label: string;
  onOpen?: () => void;
  children: ReactNode;
}) => (
  <details className="mr-reveal" onToggle={(e) => e.currentTarget.open && onOpen?.()}>
    <summary>{label}</summary>
    <div>{children}</div>
  </details>
);

const VisualFigure = ({
  id,
  visual,
  altText,
  caption,
  look,
}: {
  id: Id;
  visual: Extract<Block, { type: "visual" }>["visual"];
  altText: string;
  caption?: string;
  look: StepLook;
}) => {
  const { onVisual } = look;
  const onResult = useCallback((error: string | null) => onVisual?.(id, error), [onVisual, id]);
  const other = visual.type === "code" ? look.snippet?.(visual, caption ?? altText) : null;
  return (
    <figure data-visual={visual.type} data-visual-id={id}>
      {visual.type === "code" && (other || visual.language !== "text") && (
        <div className="mr-codehead">{other?.head ?? codeName(visual.language)}</div>
      )}
      {other?.note}
      <VisualView
        visual={other?.visual ?? visual}
        altText={altText}
        dark={look.dark}
        locale={look.locale}
        say={look.say}
        onResult={onResult}
      />
      {caption && (
        <figcaption>
          <InlineText text={caption} />
        </figcaption>
      )}
    </figure>
  );
};

const Items = ({ items, ordered = false }: { items: readonly string[]; ordered?: boolean }) => {
  const List = ordered ? "ol" : "ul";
  return (
    <List>
      {items.map((text, i) => (
        <li key={i}>
          <InlineText text={text} />
        </li>
      ))}
    </List>
  );
};

/** Labels are offered in the order of the alphabet, which gives nothing away. */
const labelsOf = (e: Extract<Exercise, { kind: "label_visual" }>) =>
  [...e.answer.labels].sort((a, b) => a.localeCompare(b));

/**
 * Marks an answer. "given" holds the chosen options, the items in their order, the partner of
 * every item on the left, or the number.
 */
export const isRight = (e: Exercise, given: readonly number[], words = ""): boolean => {
  switch (e.kind) {
    case "choice":
      return (
        given.length === new Set(e.answer.correct).size &&
        given.every((i) => e.answer.correct.includes(i))
      );
    case "numeric":
      return (
        given.length === 1 &&
        // A little room for rounding, so 0.1 + 0.2 counts as 0.3.
        Math.abs(given[0]! - e.answer.value) <= e.answer.tolerance + 1e-9 * Math.abs(e.answer.value)
      );
    case "short_answer":
      return isAccepted(e.answer.accepted, words);
    case "order":
      // Two items may have the same words.
      return (
        given.length === e.data.items.length &&
        given.every((at, i) => e.data.items[at] === e.data.items[e.answer.order[i]!])
      );
    case "match":
      return (
        given.length === e.data.left.length &&
        given.every((r, l) => e.answer.pairs.some(([x, y]) => x === l && y === r))
      );
    case "label_visual": {
      const labels = labelsOf(e);
      return (
        given.length === e.data.slots.length &&
        given.every((at, i) => labels[at] === e.answer.labels[i])
      );
    }
    case "do_it_offline":
      return false;
  }
};

const LETTERS = "ABCDEFGHIJKL";

/** Press the items one after the other. Pressing again takes one back. */
const Ordering = ({
  items,
  picked,
  onPick,
}: {
  items: readonly string[];
  picked: readonly number[];
  onPick: (picked: readonly number[]) => void;
}) => (
  <div className="mr-options">
    {items.map((item, i) => {
      const at = picked.indexOf(i);
      return (
        <button
          key={i}
          type="button"
          aria-pressed={at >= 0}
          onClick={() => onPick(at >= 0 ? picked.filter((x) => x !== i) : [...picked, i])}
        >
          <b className="mr-badge">{at >= 0 ? at + 1 : ""}</b>
          <span>
            <InlineText text={item} />
          </span>
        </button>
      );
    })}
  </div>
);

/** Choose one on the left, then its partner. The next one on the left is then chosen by itself. */
const Pairing = ({
  left,
  right,
  picked,
  onPick,
  say,
}: {
  left: readonly string[];
  right: readonly string[];
  /** The partner of each item on the left, or -1. */
  picked: readonly number[];
  onPick: (picked: readonly number[]) => void;
  say: Say;
}) => {
  const [chosen, setChosen] = useState(0);
  const all = left.map((_, i) => picked[i] ?? -1);
  return (
    <div className="mr-pairs">
      <div className="mr-options" role="group" aria-label={say("block.left")}>
        {left.map((item, i) => (
          <button key={i} type="button" aria-pressed={i === chosen} onClick={() => setChosen(i)}>
            <span>
              <InlineText text={item} />
            </span>
            <b className="mr-badge">{all[i]! >= 0 ? LETTERS[all[i]!] : ""}</b>
          </button>
        ))}
      </div>
      <div className="mr-options" role="group" aria-label={say("block.partners")}>
        {right.map((item, r) => (
          <button
            key={r}
            type="button"
            data-used={all.includes(r) || undefined}
            onClick={() => {
              const next = all.with(chosen, r);
              onPick(next);
              const open = next.indexOf(-1);
              if (open >= 0) setChosen(open);
            }}
          >
            <b className="mr-badge">{LETTERS[r]}</b>
            <span>
              <InlineText text={item} />
            </span>
          </button>
        ))}
      </div>
    </div>
  );
};

const Written = ({
  value,
  unit,
  say,
  onChange,
}: {
  value: string;
  /** Null when words are asked for and not a number. */
  unit: string | null;
  say: Say;
  onChange: (value: string) => void;
}) => (
  <label className="mr-number">
    <span>{say("block.yourAnswer")}</span>
    <span>
      <input
        {...(unit === null ? { "data-words": true, spellCheck: false } : { inputMode: "decimal" })}
        autoComplete="off"
        autoCapitalize="off"
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
      />
      {unit}
    </span>
  </label>
);

type Marked = Exclude<Exercise, { kind: "do_it_offline" }>;
const Attempt = ({
  id,
  exercise: e,
  look,
  helped,
  rate,
  onTry,
}: {
  id: Id;
  exercise: Marked;
  look: StepLook;
  /** There are hints to open. */
  helped: boolean;
  /** Asks how sure the learner is, before the first try. */
  rate: boolean;
  onTry: (right: boolean, sure: Attempted["sure"]) => void;
}) => {
  const { say } = look;
  const name = useId();
  const [picked, setPicked] = useState<readonly number[]>([]);
  const [words, setWords] = useState("");
  const [result, setResult] = useState<boolean | null>(null);
  const [sure, setSure] = useState<Attempted["sure"]>();
  const [tried, setTried] = useState(false);
  const change = (next: readonly number[]) => {
    setResult(null);
    setPicked(next);
  };
  const write = (next: string) => {
    setResult(null);
    setWords(next);
  };
  const one = e.kind === "choice" && e.answer.correct.length === 1;
  const number = Number(words.trim().replace(",", "."));
  const given =
    e.kind !== "numeric" ? picked : words.trim() && !Number.isNaN(number) ? [number] : [];
  const complete = (): boolean => {
    switch (e.kind) {
      case "short_answer":
        return words.trim() !== "";
      case "order":
        return given.length === e.data.items.length;
      case "match":
      case "label_visual":
        return given.length > 0 && !given.includes(-1);
      default:
        return given.length > 0;
    }
  };
  const field = () => {
    switch (e.kind) {
      case "choice":
        return (
          <div className="mr-options" role={one ? "radiogroup" : "group"} aria-label={e.prompt}>
            {e.data.options.map((option, i) => (
              <label
                key={i}
                data-result={result !== null && picked.includes(i) ? result : undefined}
              >
                <input
                  type={one ? "radio" : "checkbox"}
                  name={name}
                  checked={picked.includes(i)}
                  onChange={() =>
                    change(
                      one
                        ? [i]
                        : picked.includes(i)
                          ? picked.filter((x) => x !== i)
                          : [...picked, i],
                    )
                  }
                />
                <span>
                  <InlineText text={option} />
                </span>
              </label>
            ))}
          </div>
        );
      case "numeric":
        return <Written value={words} unit={e.data.unit} say={say} onChange={write} />;
      case "short_answer":
        return (
          <>
            <p className="mr-kind">{say("block.maxWords", { count: e.data.maxWords })}</p>
            <Written value={words} unit={null} say={say} onChange={write} />
          </>
        );
      case "order":
        return <Ordering items={e.data.items} picked={picked} onPick={change} />;
      case "match":
        return (
          <Pairing
            left={e.data.left}
            right={e.data.right}
            picked={picked}
            onPick={change}
            say={say}
          />
        );
      case "label_visual":
        return (
          <>
            <VisualFigure id={id} visual={e.data.visual} altText={e.prompt} look={look} />
            <Pairing
              left={e.data.slots}
              right={labelsOf(e)}
              picked={picked}
              onPick={change}
              say={say}
            />
          </>
        );
    }
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!complete()) return;
        const right = isRight(e, given, words);
        setResult(right);
        setTried(true);
        onTry(right, sure);
      }}
    >
      {field()}
      {rate && !tried && (
        <div className="mr-sure-of" role="group" aria-label={say("sure.ask")}>
          <span>{say("sure.ask")}</span>
          {(["guess", "think", "sure"] as const).map((x) => (
            <button
              key={x}
              type="button"
              aria-pressed={sure === x}
              onClick={() => setSure(sure === x ? undefined : x)}
            >
              {say(`sure.${x}`)}
            </button>
          ))}
        </div>
      )}
      <Button type="submit" kind="primary" disabled={!complete()}>
        {say("block.check")}
      </Button>
      <div aria-live="polite" className="mr-result">
        {result !== null && (
          <Notice tone={result ? "good" : "info"}>
            <strong>
              {say(result ? "block.right" : helped ? "block.notYet" : "block.notYetAlone")}
            </strong>
            {result && <RichText text={e.explanation} />}
          </Notice>
        )}
      </div>
    </form>
  );
};

/** Called for every answer. The first one counts, but learners may correct their own mark. */
type OnAnswer = (answer: Attempted, own?: boolean) => void;

/** What a program cannot mark, the learner compares and marks. */
const SelfMark = ({ say, onAnswer }: { say: Say; onAnswer?: OnAnswer | undefined }) => {
  const [mark, setMark] = useState<boolean | null>(null);
  if (!onAnswer) return null;
  return (
    <div className="mr-selfmark" role="group" aria-label={say("block.howWasIt")}>
      <span>{say("block.howWasIt")}</span>
      {[true, false].map((right) => (
        <Button
          key={String(right)}
          aria-pressed={mark === right}
          onClick={() => {
            setMark(right);
            onAnswer({ right, hints: 0, shown: false }, true);
          }}
        >
          {say(right ? "block.hadIt" : "block.hadNot")}
        </Button>
      ))}
    </div>
  );
};

const Answer = ({ exercise: e, look: { say, locale } }: { exercise: Exercise; look: StepLook }) => {
  switch (e.kind) {
    case "choice":
      return <Items items={e.answer.correct.map((i) => e.data.options[i]!)} />;
    case "short_answer":
      return <Items items={e.answer.accepted} />;
    case "numeric": {
      const number = new Intl.NumberFormat(locale, { maximumSignificantDigits: 8 });
      const value = `${number.format(e.answer.value)} ${e.data.unit}`.trim();
      return (
        <p>
          {e.answer.tolerance === 0
            ? value
            : say("block.tolerance", { value, tolerance: number.format(e.answer.tolerance) })}
        </p>
      );
    }
    case "order":
      return <Items ordered items={e.answer.order.map((i) => e.data.items[i]!)} />;
    case "match":
      return (
        <ul>
          {e.answer.pairs.map(([l, r], i) => (
            <li key={i}>
              <InlineText text={e.data.left[l]!} /> {say("block.pairWith")}{" "}
              <InlineText text={e.data.right[r]!} />
            </li>
          ))}
        </ul>
      );
    case "label_visual":
      return (
        <ul>
          {e.answer.labels.map((label, i) => (
            <li key={i}>{say("block.slot", { slot: e.data.slots[i]!, label })}</li>
          ))}
        </ul>
      );
    case "do_it_offline":
      return <RichText text={e.answer.successLooksLike} />;
  }
};

const Practice = ({
  id,
  exercise,
  look,
  onAnswer,
  help,
}: {
  id: Id;
  exercise: Exercise;
  look: StepLook;
  onAnswer?: OnAnswer | undefined;
  help?: HelpRule | undefined;
}) => {
  const { say } = look;
  const [opened, setOpened] = useState(0);
  const [tries, setTries] = useState(0);
  const [right, setRight] = useState(false);
  const [shown, setShown] = useState(false);
  const own = exercise.kind === "do_it_offline";
  const count = exercise.hints.length;
  const now = help?.({ hints: count, opened, tries, right }) ?? { hints: count, answer: true };
  /** All that can ever be opened here. */
  const total = help?.({ hints: count, opened: count, tries, right }).hints ?? count;
  // Each hint sits inside the one before, so the strong ones cannot be opened first.
  const hints = exercise.hints.slice(0, now.hints).reduceRight<ReactNode>(
    (next, hint, i) => (
      <Reveal
        label={say("block.hint", { number: i + 1, total })}
        onOpen={() => setOpened((n) => Math.max(n, i + 1))}
      >
        <RichText text={hint} />
        {next}
      </Reveal>
    ),
    null,
  );
  return (
    <>
      <h2>{say("block.practice")}</h2>
      <p className="mr-kind">
        {say(
          exercise.kind === "choice" && exercise.answer.correct.length > 1
            ? "practice.choiceMany"
            : `practice.${exercise.kind}`,
        )}
      </p>
      <RichText text={exercise.prompt} />
      {exercise.kind === "do_it_offline" ? (
        <Items items={exercise.data.checklist} />
      ) : (
        <Attempt
          id={id}
          exercise={exercise}
          look={look}
          helped={total > 0}
          rate={onAnswer !== undefined}
          onTry={(ok, sure) => {
            setTries((n) => n + 1);
            if (ok) setRight(true);
            // The hints and the answer that count are those from before the first try.
            onAnswer?.({ right: ok && !shown, hints: opened, shown, sure });
          }}
        />
      )}
      {hints}
      {/* What was done away from the screen is compared by the learner, so they need it. */}
      {now.answer || own ? (
        <Reveal label={say("block.showAnswer")} onOpen={() => setShown(true)}>
          <Answer exercise={exercise} look={look} />
          <RichText text={exercise.explanation} />
        </Reveal>
      ) : (
        <p className="mr-kind">{say(total > 1 ? "help.afterHints" : "help.afterTry")}</p>
      )}
      {own && <SelfMark say={say} onAnswer={onAnswer} />}
    </>
  );
};

const SourceLink = ({ source }: { source: Source | undefined }) =>
  source && (
    <a href={source.url} target="_blank" rel="noreferrer">
      {source.title}
    </a>
  );

const QUESTIONS: readonly Block["type"][] = ["predict", "practice", "explain_back", "project"];
/** What a learner does, and not what they learn from. It comes after the lesson. */
export const isQuestion = (b: Block) => QUESTIONS.includes(b.type);
/** A list and nothing else is the summary of the step. */
const isSummary = (b: Block) => b.type === "text" && /^(?:[-*] [^\n]+(?:\n|$)){2,}$/.test(b.body);

/** A first line in bold, alone in its paragraph, is the heading of the card. */
const headed = (body: string): { heading: string; rest: string } => {
  const [, heading = "", rest = body] = /^\*\*([^*\n]+)\*\*\n\n([\s\S]+)$/.exec(body) ?? [];
  return { heading, rest };
};

/** A picture or a snippet stands next to the words before it. */
const cardsOf = (blocks: readonly Block[]): Block[][] =>
  blocks.reduce<Block[][]>((cards, b) => {
    const last = cards.at(-1);
    if (b.type === "visual" && last?.[0]?.type === "text") last.push(b);
    else cards.push([b]);
    return cards;
  }, []);

const LONGEST_TOLD = 3000;
/** In own words. Afterwards the points are open, and the mark of the learner is the last word. */
const ExplainBack = ({
  block: b,
  look,
  onAnswer,
}: {
  block: Extract<Block, { type: "explain_back" }>;
  look: StepLook;
  onAnswer?: OnAnswer | undefined;
}) => {
  const { say } = look;
  const id = useId();
  const [text, setText] = useState("");
  const [sent, setSent] = useState("");
  // Only while a learner answers, and not where a step is looked over.
  const reader = onAnswer && look.compare?.(b);
  const told = reader?.told?.text === sent && sent ? reader.told : null;
  const all = told !== null && !told.mistakes.length && told.points.every((p) => p.said === "yes");
  const answer = useRef(onAnswer);
  useEffect(() => {
    answer.current = onAnswer;
  });
  useEffect(() => {
    if (told) answer.current?.({ right: all, hints: 0, shown: false });
  }, [told, all]);
  const alone = !reader || reader.failed || told !== null;
  return (
    <>
      <h2>{say("block.explainBack")}</h2>
      <RichText text={b.prompt} />
      {reader && (
        <form
          className="mr-tell"
          onSubmit={(e) => {
            e.preventDefault();
            const words = text.trim();
            if (!words) return;
            setSent(words);
            reader.send(words);
          }}
        >
          <label htmlFor={id}>{say("tell.yours")}</label>
          <textarea
            id={id}
            rows={5}
            dir="auto"
            maxLength={LONGEST_TOLD}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <Button
            type="submit"
            kind={told ? "secondary" : "primary"}
            disabled={!text.trim() || (reader.waits && text.trim() === sent)}
          >
            {say("tell.go")}
          </Button>
        </form>
      )}
      <div role="status">
        {told && (
          <>
            {all && <p>{say("tell.all")}</p>}
            <ul className="mr-told">
              {told.points.map((p) => (
                <li key={p.point} data-said={p.said}>
                  <strong>{say(`tell.${p.said}`)}</strong> <InlineText text={p.point} />
                  {p.quote && <q dir="auto">{p.quote}</q>}
                </li>
              ))}
              {told.mistakes.map((m) => (
                <li key={m.quote} data-said="wrong">
                  <strong>{say("tell.wrong")}</strong> <q dir="auto">{m.quote}</q>
                  <span>{m.why}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        {sent && reader?.note}
      </div>
      {alone && !told && (
        <Reveal label={say("block.mention")}>
          <Items items={b.mustMention} />
        </Reveal>
      )}
      {alone && <SelfMark say={say} onAnswer={onAnswer} />}
    </>
  );
};

export const BlockView = ({
  block: b,
  sources,
  look,
  onAnswer,
  help,
}: {
  block: Block;
  sources: Readonly<Record<Id, Source>>;
  look: StepLook;
  onAnswer?: OnAnswer | undefined;
  /** Without it all help is there. */
  help?: HelpRule | undefined;
}) => {
  const { say } = look;
  switch (b.type) {
    case "text": {
      const { heading, rest } = headed(b.body);
      return (
        <>
          {isSummary(b) ? (
            <h2>{say("block.short")}</h2>
          ) : (
            heading && (
              <h2>
                <InlineText text={heading} />
              </h2>
            )
          )}
          <RichText text={rest} />
        </>
      );
    }
    case "predict":
      return (
        <>
          <h2>{say("block.predict")}</h2>
          <RichText text={b.question} />
          <Reveal label={say("block.showAnswer")}>
            <RichText text={b.reveal} />
          </Reveal>
          <SelfMark say={say} onAnswer={onAnswer} />
        </>
      );
    case "worked_example":
      return (
        <>
          <h2>{say("block.example")}</h2>
          <RichText text={b.problem} />
          <ol>
            {b.parts.map((part, i) => (
              <li key={i}>
                <RichText text={part.text} />
              </li>
            ))}
          </ol>
        </>
      );
    case "visual":
      return (
        <VisualFigure
          id={b.id}
          visual={b.visual}
          altText={b.altText}
          caption={b.caption}
          look={look}
        />
      );
    case "practice":
      return (
        <Practice id={b.id} exercise={b.exercise} look={look} onAnswer={onAnswer} help={help} />
      );
    case "explain_back":
      return <ExplainBack block={b} look={look} onAnswer={onAnswer} />;
    case "project":
      return (
        <>
          <h2>{say("block.project")}</h2>
          <RichText text={b.brief} />
          <Items items={b.checklist} />
          <SelfMark say={say} onAnswer={onAnswer} />
        </>
      );
    case "resource": {
      const source = sources[b.sourceId];
      const video = source && videoIdOf(source.url);
      if (video) return <VideoCard key={video} id={video} source={source} say={say} />;
      return (
        <>
          <h2>{say("block.resource")}</h2>
          <p>
            <SourceLink source={sources[b.sourceId]} />
          </p>
          <RichText text={b.why} />
        </>
      );
    }
    case "warning":
      return (
        <>
          <h2>{say("block.warning")}</h2>
          <RichText text={b.body} />
        </>
      );
  }
};

const ClaimList = ({
  claims,
  sources,
  say,
}: {
  claims: readonly Claim[];
  sources: Readonly<Record<Id, Source>>;
  say: Say;
}) => (
  <details className="mr-claims">
    <summary>{say("claim.title", { count: claims.length })}</summary>
    <ol>
      {claims.map((c) => (
        <li key={c.id} data-claim={c.id} tabIndex={-1}>
          {c.text} <em data-status={c.status}>{say(`claim.${c.status}`)}</em>
          {c.evidence.map((e, i) => (
            <blockquote key={i}>
              <q>{e.quote}</q> <SourceLink source={sources[e.sourceId]} />
            </blockquote>
          ))}
        </li>
      ))}
    </ol>
  </details>
);

const Section = ({ block, children }: { block: Block; children: ReactNode }) => (
  <section
    className="mr-block"
    data-block={block.type}
    data-summary={isSummary(block) || undefined}
    tabIndex={-1}
  >
    {children}
  </section>
);

/**
 * One step to learn from: short cards, each with its picture. The questions are a screen of their
 * own (StepTest). Only "whole" shows them below, to look over a step.
 */
export const StepView = ({
  step,
  sources,
  look,
  whole = false,
  children,
}: {
  step: Step;
  sources: Readonly<Record<Id, Source>>;
  look: StepLook;
  whole?: boolean;
  /** Comes after the lesson, for example a button to the questions. */
  children?: ReactNode;
}) => {
  const root = useRef<HTMLElement>(null);
  const { say } = look;
  const context = useMemo(
    () => ({
      claims: step.claims,
      say,
      open: (id: string) => {
        const fact = root.current?.querySelector<HTMLElement>(`[data-claim="${CSS.escape(id)}"]`);
        const list = fact?.closest("details");
        if (list) list.open = true;
        fact?.focus();
      },
    }),
    [step, say],
  );
  const questions = step.blocks.filter(isQuestion);
  return (
    <Claims value={context}>
      <article ref={root} className="mr-step" {...inLanguage(look)}>
        <header>
          <h1>
            {look.number && (
              <>
                <span className="mr-stepnumber">{look.number}.</span>{" "}
              </>
            )}
            {step.title}
          </h1>
          <p>
            {step.goal}. {say("step.minutes", { count: step.minutes })}
          </p>
        </header>
        {cardsOf(step.blocks.filter((b) => !isQuestion(b))).map((card) => (
          <div key={card[0]!.id} className="mr-lesson" data-shows={card.length > 1 || undefined}>
            {card.map((b) => (
              <Section key={b.id} block={b}>
                <BlockView block={b} sources={sources} look={look} />
              </Section>
            ))}
          </div>
        ))}
        {whole &&
          questions.map((b) => (
            <Section key={b.id} block={b}>
              <BlockView block={b} sources={sources} look={look} />
            </Section>
          ))}
        {children}
        {step.claims.length > 0 && <ClaimList claims={step.claims} sources={sources} say={say} />}
      </article>
    </Claims>
  );
};

export interface TestResult {
  right: number;
  total: number;
}

export interface Question {
  block: Block;
  claims: readonly Claim[];
  /** Where it comes from, when the questions come from several lessons. */
  from?: { title: string; href: string } | undefined;
  /** Of the question, where it is not that of the page. */
  language?: StepLook["language"];
}

/**
 * Questions one after the other, from one lesson or from many.
 * Nothing is lost by a wrong answer: it can be tried again.
 */
export const StepTest = ({
  questions: all,
  look,
  help,
  words,
  onAnswer,
  onDone,
  onBack,
}: {
  /** The ones of the moment when it began. */
  questions: readonly Question[];
  look: StepLook;
  help?: HelpRule | undefined;
  /** What the last screen says. */
  words: { allRight: string; missed: string; finish: string };
  /** Once for each question that was answered in the first round. */
  onAnswer: (question: Question, answer: Attempted) => void;
  onDone: (result: TestResult) => void;
  /** To look something up in the lesson. */
  onBack?: () => void;
}) => {
  const { say } = look;
  /** The questions of this round. The second round has only those that were missed. */
  const [round, setRound] = useState({ number: 1, questions: all });
  const [at, setAt] = useState(0);
  const [first, setFirst] = useState<Readonly<Record<Id, Attempted>>>({});
  const [score, setScore] = useState<TestResult | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const question = round.questions[at];
  const block = question?.block;
  const context = useMemo(
    () => ({ claims: question?.claims ?? [], say, open: () => undefined }),
    [question, say],
  );
  const missed = round.questions.filter((q) => !first[q.block.id]?.right);
  // Before the next key can be pressed, so that no key goes to a question that is gone.
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [at, round]);
  const next = () => {
    const answer = question && first[question.block.id];
    if (answer && round.number === 1) onAnswer(question, answer);
    setAt(at + 1);
    if (at + 1 < round.questions.length) return;
    // The first round is the honest one.
    setScore((s) => s ?? { right: all.length - missed.length, total: all.length });
  };
  if (!question || !block)
    return (
      <Claims value={context}>
        <article className="mr-step mr-test" {...inLanguage(look)}>
          <h1 ref={heading} tabIndex={-1}>
            {say("test.result", {
              right: round.questions.length - missed.length,
              total: round.questions.length,
            })}
          </h1>
          <p>{missed.length ? words.missed : words.allRight}</p>
          <ul className="mr-marks">
            {round.questions.map(({ block: b, language }) => (
              <li key={b.id} data-right={first[b.id]?.right ?? false} {...language}>
                <span>
                  <InlineText text={promptOf(b)} />
                </span>{" "}
                <small>{say(first[b.id]?.right ? "test.right" : "test.notYet")}</small>
              </li>
            ))}
          </ul>
          <div className="mr-actions">
            <Button
              kind="primary"
              className="mr-button mr-wide"
              onClick={() => onDone(score ?? { right: 0, total: all.length })}
            >
              {words.finish}
            </Button>
            {missed.length > 0 && (
              <Button
                onClick={() => {
                  setRound({ number: round.number + 1, questions: missed });
                  setFirst({});
                  setAt(0);
                }}
              >
                {say("test.again", { count: missed.length })}
              </Button>
            )}
            {onBack && <Button onClick={onBack}>{say("test.back")}</Button>}
          </div>
        </article>
      </Claims>
    );
  const answered = Object.hasOwn(first, block.id);
  return (
    <Claims value={context}>
      <article
        className="mr-step mr-test"
        {...inLanguage(question.language ? { ...look, language: question.language } : look)}
      >
        <h1 ref={heading} tabIndex={-1}>
          {say("test.question", { number: at + 1, total: round.questions.length })}
        </h1>
        {question.from && (
          <p className="mr-from">
            <a href={question.from.href}>{question.from.title}</a>
          </p>
        )}
        <Section key={`${round.number} ${block.id}`} block={block}>
          <BlockView
            block={block}
            sources={{}}
            look={look}
            help={help}
            onAnswer={(answer, own = false) =>
              setFirst((f) =>
                Object.hasOwn(f, block.id) && !own ? f : { ...f, [block.id]: answer },
              )
            }
          />
        </Section>
        <div className="mr-actions">
          <Button kind={answered ? "primary" : "secondary"} onClick={next}>
            {say(
              !answered
                ? "test.skip"
                : at + 1 < round.questions.length
                  ? "test.next"
                  : "test.toResult",
            )}
          </Button>
          {onBack && <Button onClick={onBack}>{say("test.back")}</Button>}
        </div>
      </article>
    </Claims>
  );
};
const promptOf = (b: Block): string =>
  b.type === "practice"
    ? b.exercise.prompt
    : b.type === "predict"
      ? b.question
      : b.type === "explain_back"
        ? b.prompt
        : b.type === "project"
          ? b.brief
          : "";
