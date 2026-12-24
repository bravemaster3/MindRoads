import { VideoCard, videoIdOf } from "./video.tsx";
import type { Block, Claim, Exercise, Id, Source, Step } from "@mindroads/format";
import "./renderers.css";
import { Button, Notice } from "@mindroads/ui";
import { useCallback, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { VisualView } from "./index.tsx";
import { Claims, RichText, InlineText } from "./inline.tsx";
import type { Say } from "./labels.ts";

export interface StepLook {
  dark: boolean;
  locale: string;
  say: Say;
  /** Called once per drawing, with the reason when it failed. */
  onVisual?: (id: Id, error: string | null) => void;
}

const Reveal = ({ label, children }: { label: string; children: ReactNode }) => (
  <details className="mr-reveal">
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
  return (
    <figure data-visual={visual.type} data-visual-id={id}>
      <VisualView
        visual={visual}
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

/** Marks a choice or a number. The other kinds are compared by the learner. */
export const isRight = (e: Exercise, given: readonly number[]): boolean =>
  e.kind === "choice"
    ? given.length === new Set(e.answer.correct).size &&
      given.every((i) => e.answer.correct.includes(i))
    : e.kind === "numeric" &&
      given.length === 1 &&
      // A little room for rounding, so 0.1 + 0.2 counts as 0.3.
      Math.abs(given[0]! - e.answer.value) <= e.answer.tolerance + 1e-9 * Math.abs(e.answer.value);

const Attempt = ({
  exercise: e,
  say,
}: {
  exercise: Extract<Exercise, { kind: "choice" | "numeric" }>;
  say: Say;
}) => {
  const name = useId();
  const [picked, setPicked] = useState<readonly number[]>([]);
  const [words, setWords] = useState("");
  const [result, setResult] = useState<boolean | null>(null);
  const one = e.kind === "choice" && e.answer.correct.length === 1;
  const number = Number(words.trim().replace(",", "."));
  const given =
    e.kind === "choice" ? picked : words.trim() && !Number.isNaN(number) ? [number] : [];
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (given.length) setResult(isRight(e, given));
      }}
    >
      {e.kind === "choice" ? (
        <div className="mr-options" role={one ? "radiogroup" : "group"} aria-label={e.prompt}>
          {e.data.options.map((option, i) => (
            <label key={i} data-result={result !== null && picked.includes(i) ? result : undefined}>
              <input
                type={one ? "radio" : "checkbox"}
                name={name}
                checked={picked.includes(i)}
                onChange={() => {
                  setResult(null);
                  setPicked((now) =>
                    one ? [i] : now.includes(i) ? now.filter((x) => x !== i) : [...now, i],
                  );
                }}
              />
              <span>
                <InlineText text={option} />
              </span>
            </label>
          ))}
        </div>
      ) : (
        <label className="mr-number">
          <span>{say("block.yourAnswer")}</span>
          <span>
            <input
              inputMode="decimal"
              autoComplete="off"
              value={words}
              onChange={(event) => {
                setResult(null);
                setWords(event.currentTarget.value);
              }}
            />
            {e.data.unit}
          </span>
        </label>
      )}
      <Button type="submit" kind="primary" disabled={given.length === 0}>
        {say("block.check")}
      </Button>
      <div aria-live="polite" className="mr-result">
        {result !== null && (
          <Notice tone={result ? "good" : "info"}>
            <strong>{say(result ? "block.right" : "block.notYet")}</strong>
            {result && <RichText text={e.explanation} />}
          </Notice>
        )}
      </div>
    </form>
  );
};

const Question = ({ id, exercise: e, look }: { id: Id; exercise: Exercise; look: StepLook }) => {
  const { say } = look;
  switch (e.kind) {
    case "choice":
    case "numeric":
      return <Attempt exercise={e} say={say} />;
    case "short_answer":
      return <p>{say("block.maxWords", { count: e.data.maxWords })}</p>;
    case "order":
      return <Items items={e.data.items} />;
    case "match":
      return (
        <div className="mr-pairs">
          <Items items={e.data.left} />
          <Items items={e.data.right} />
        </div>
      );
    case "label_visual":
      return (
        <>
          <VisualFigure id={id} visual={e.data.visual} altText={e.prompt} look={look} />
          <Items items={e.data.slots} />
        </>
      );
    case "do_it_offline":
      return <Items items={e.data.checklist} />;
  }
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

const Practice = ({ id, exercise, look }: { id: Id; exercise: Exercise; look: StepLook }) => {
  const { say } = look;
  // Each hint sits inside the one before, so the strong ones cannot be opened first.
  const hints = exercise.hints.reduceRight<ReactNode>(
    (next, hint, i) => (
      <Reveal label={say("block.hint", { number: i + 1, total: exercise.hints.length })}>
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
      <Question id={id} exercise={exercise} look={look} />
      {hints}
      <Reveal label={say("block.showAnswer")}>
        <Answer exercise={exercise} look={look} />
        <RichText text={exercise.explanation} />
      </Reveal>
    </>
  );
};

const SourceLink = ({ source }: { source: Source | undefined }) =>
  source && (
    <a href={source.url} target="_blank" rel="noreferrer">
      {source.title}
    </a>
  );

export const BlockView = ({
  block: b,
  sources,
  look,
}: {
  block: Block;
  sources: Readonly<Record<Id, Source>>;
  look: StepLook;
}) => {
  const { say } = look;
  switch (b.type) {
    case "text":
      return <RichText text={b.body} />;
    case "predict":
      return (
        <>
          <h2>{say("block.predict")}</h2>
          <RichText text={b.question} />
          <Reveal label={say("block.showAnswer")}>
            <RichText text={b.reveal} />
          </Reveal>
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
                {part.hidden ? (
                  <Reveal label={say("block.showPart")}>
                    <RichText text={part.text} />
                  </Reveal>
                ) : (
                  <RichText text={part.text} />
                )}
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
      return <Practice id={b.id} exercise={b.exercise} look={look} />;
    case "explain_back":
      return (
        <>
          <h2>{say("block.explainBack")}</h2>
          <RichText text={b.prompt} />
          <Reveal label={say("block.mention")}>
            <Items items={b.mustMention} />
          </Reveal>
        </>
      );
    case "project":
      return (
        <>
          <h2>{say("block.project")}</h2>
          <RichText text={b.brief} />
          <Items items={b.checklist} />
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

/** One step. The full hint ladder, reviews and help styles belong to the learning package (Phase 3). */
export const StepView = ({
  step,
  sources,
  look,
  shown = step.blocks.length,
  children,
}: {
  step: Step;
  sources: Readonly<Record<Id, Source>>;
  look: StepLook;
  /** How many blocks are open so far. */
  shown?: number;
  /** Comes after the last open block, for example a button to go on. */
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
  return (
    <Claims value={context}>
      <article ref={root} className="mr-step" lang={look.locale}>
        <header>
          <h1>{step.title}</h1>
          <p>
            {step.goal}. {say("step.minutes", { count: step.minutes })}
          </p>
        </header>
        {step.blocks.slice(0, shown).map((b) => (
          <section key={b.id} className="mr-block" data-block={b.type} tabIndex={-1}>
            <BlockView block={b} sources={sources} look={look} />
          </section>
        ))}
        {children}
        {step.claims.length > 0 && <ClaimList claims={step.claims} sources={sources} say={say} />}
      </article>
    </Claims>
  );
};
