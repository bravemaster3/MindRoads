import {
  asksAboutText,
  choosing,
  isClosed,
  isRight,
  marking,
  nameOfQuestion,
  resultOf,
  type Sitting,
} from "@mindroads/learning";
import { Button, Info, Notice } from "@mindroads/ui";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { Say } from "./labels.ts";

/** A question of an old exam, word for word, as the app and the hub show it. */
export interface PaperQuestionView {
  paper: string;
  at: number;
  text: string;
  options: readonly string[];
  right: readonly number[];
  opens: number;
  /** The words speak of a picture. */
  picture?: boolean;
  /** Addresses of the pictures. */
  images?: readonly string[] | undefined;
}
type Question = PaperQuestionView;
interface Look {
  say: Say;
  /** The language of the exam. */
  language: { lang: string; dir?: "ltr" | "rtl" };
}

/** From the paper itself. Nothing but the picture was cut out, so no answer is on it. */
const Images = ({ of: { images = [] }, say }: { of: Question; say: Say }) =>
  images.length === 0 ? null : (
    <div className="mr-examimages">
      {images.map((src, i) => (
        <img key={i} src={src} alt={say("exam.image", { number: i + 1, total: images.length })} />
      ))}
    </div>
  );

/** The options of a question. Several can be chosen when several are right. */
const ExamOptions = ({
  question: q,
  chosen,
  name,
  language,
  onChoose,
}: {
  question: Question;
  chosen: readonly number[];
  name: string;
  language: Look["language"];
  onChoose: (choice: number[]) => void;
}) => {
  const several = q.right.length > 1;
  const after = (i: number) =>
    !several ? [i] : chosen.includes(i) ? chosen.filter((x) => x !== i) : [...chosen, i];
  return (
    <div className="mr-examoptions" {...language}>
      {q.options.map((option, i) => (
        <label key={option}>
          <input
            type={several ? "checkbox" : "radio"}
            name={name}
            checked={chosen.includes(i)}
            onChange={() => onChoose(after(i))}
          />
          <span>{option}</span>
        </label>
      ))}
    </div>
  );
};

/** What is missing here to answer it, and where it can be found. */
const Missing = ({ of: q, url, say }: { of: Question; url: string | undefined; say: Say }) => {
  const key =
    q.picture && !q.images?.length ? "exam.picture" : asksAboutText(q.text) ? "exam.article" : null;
  return (
    key && (
      <Notice tone="info">
        {say(key)}{" "}
        {url && (
          <a href={url} target="_blank" rel="noreferrer">
            {say("exam.paper")}
          </a>
        )}
      </Notice>
    )
  );
};

/** The next question begins at the top, also for who listens to the page. */
const useTop = (at: number) => {
  const title = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (!first.current) window.scrollTo(0, 0);
    title.current?.focus({ preventScroll: true });
    first.current = false;
  }, [at]);
  return title;
};

const clock = (seconds: number) => {
  const s = Math.max(0, Math.round(seconds));
  const [h, m] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60)];
  const two = (x: number) => String(x).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
};
const SAVE_EACH = 15;

/** A whole exam, with a clock and no help. The caller keeps what was answered. */
export const ExamSitting = ({
  sitting: saved,
  asked,
  urlOf,
  onKeep,
  say,
  language,
}: Look & {
  sitting: Sitting;
  /** By place in the sitting. Empty where the question is gone. */
  asked: readonly (Question | undefined)[];
  urlOf: (paper: string) => string | undefined;
  onKeep: (s: Sitting) => void;
}) => {
  const id = useId();
  const [s, setS] = useState(saved);
  const now = useRef(s);
  const keep = useRef(onKeep);
  const [at, setAt] = useState(saved.reached);
  const [sure, setSure] = useState(false);
  const title = useTop(at);
  useEffect(() => {
    keep.current = onKeep;
  }, [onKeep]);
  const put = (next: Sitting, save = true) => {
    now.current = next;
    setS(next);
    if (save) keep.current(next);
  };
  const go = (to: number) => {
    setSure(false);
    setAt(to);
    put({ ...now.current, reached: Math.max(now.current.reached, to) });
  };
  const end = () => put({ ...now.current, ended: new Date().toISOString() });
  useEffect(() => {
    // By the clock of the computer, because a window in the background counts slowly.
    let last = Date.now();
    const timer = setInterval(() => {
      const passed = (Date.now() - last) / 1000;
      last = Date.now();
      const { spent, limit } = now.current;
      // The computer slept.
      const next = { ...now.current, spent: spent + (passed > 60 ? 0 : passed) };
      const over = limit !== null && next.spent >= limit;
      put(
        over ? { ...next, spent: limit, ended: new Date().toISOString() } : next,
        over || Math.floor(next.spent / SAVE_EACH) > Math.floor(spent / SAVE_EACH),
      );
    }, 1000);
    return () => {
      clearInterval(timer);
      if (!now.current.ended) keep.current(now.current);
    };
  }, []);
  const q = asked[at];
  const total = s.questions.length;
  const closed = isClosed(s, at, asked);
  const empty = s.questions.filter((_, i) => !s.answers[i]?.length).length;
  return (
    <div className="mr-sit">
      <div className="mr-sitbar">
        <h1 ref={title} tabIndex={-1}>
          {say("exam.number", { number: at + 1, total })}
        </h1>
        {s.limit !== null && (
          <span role="timer" data-late={s.limit - s.spent < 300 || undefined}>
            {say("exam.left", { time: clock(s.limit - s.spent) })}
          </span>
        )}
      </div>
      {q ? (
        <fieldset disabled={closed}>
          <legend {...language}>{q.text}</legend>
          <Images of={q} say={say} />
          {q.right.length > 1 && <p>{say("exam.several")}</p>}
          <ExamOptions
            question={q}
            chosen={s.answers[at] ?? []}
            name={`${id}${at}`}
            language={language}
            onChoose={(choice) => put(choosing(now.current, at, choice))}
          />
        </fieldset>
      ) : (
        <p>{say("exam.gone")}</p>
      )}
      {closed && <p className="mr-note">{say("exam.closed")}</p>}
      {q && <Missing of={q} url={urlOf(q.paper)} say={say} />}
      <div className="mr-examrow">
        <Button disabled={at === 0} onClick={() => go(at - 1)}>
          <span aria-hidden="true">{"\u2190"} </span>
          {say("exam.before")}
        </Button>
        {at + 1 < total && (
          <Button kind="primary" onClick={() => go(at + 1)}>
            {say("exam.next")}
            <span aria-hidden="true"> {"\u2192"}</span>
          </Button>
        )}
        <label className="mr-examcheck">
          <input
            type="checkbox"
            checked={s.marked.includes(at)}
            onChange={() => put(marking(now.current, at))}
          />
          {say("exam.mark")}
        </label>
        <Button kind={at + 1 === total ? "primary" : "quiet"} onClick={() => setSure(true)}>
          {say("exam.handIn")}
        </Button>
      </div>
      {sure && (
        <div className="mr-sure" role="group" aria-label={say("exam.handIn")}>
          <p>{say("exam.sure", { count: empty })}</p>
          <Button kind="primary" onClick={end}>
            {say("exam.sureYes")}
          </Button>
          <Button autoFocus onClick={() => setSure(false)}>
            {say("exam.sureNo")}
          </Button>
        </div>
      )}
      <details className="mr-examall">
        <summary>{say("exam.all")}</summary>
        <ol>
          {s.questions.map((x, i) => {
            const state = s.answers[i]?.length ? "exam.stateDone" : "exam.stateOpen";
            const mark = s.marked.includes(i);
            return (
              <li key={nameOfQuestion(x)}>
                <button
                  type="button"
                  aria-current={i === at ? "step" : undefined}
                  data-done={state === "exam.stateDone" || undefined}
                  data-mark={mark || undefined}
                  aria-label={`${i + 1}, ${say(state)}${mark ? `, ${say("exam.stateMark")}` : ""}`}
                  onClick={() => go(i)}
                >
                  {i + 1}
                </button>
              </li>
            );
          })}
        </ol>
      </details>
    </div>
  );
};

/** The score, the weakest subjects, and each missed question with its official answer. */
export const ExamResult = ({
  sitting: s,
  asked,
  areaOf,
  lessonOf,
  locale,
  say,
  language,
  section = "mr-card-plain",
}: Look & {
  sitting: Sitting;
  asked: readonly (Question | undefined)[];
  areaOf: (q: Question) => string | undefined;
  /** A link to the lesson that teaches it. */
  lessonOf: (q: Question) => ReactNode;
  locale: string;
  section?: string;
}) => {
  const result = resultOf(s, asked, (i) => asked[i] && areaOf(asked[i]));
  const minutes = Math.max(1, Math.round(s.spent / 60)).toLocaleString(locale);
  return (
    <>
      <h1 className="mr-display">
        {say("exam.score", { right: result.right, total: result.total })}
      </h1>
      <p>
        <strong>{s.name}</strong>{" "}
        {s.limit !== null && s.spent >= s.limit
          ? say("exam.takenLate")
          : say("exam.took", { minutes })}
      </p>
      {result.areas.length > 1 && (
        <section className={section}>
          <h2>{say("exam.areas")}</h2>
          <ul className="mr-sureness mr-examareas">
            {result.areas.map((x) => (
              <li key={x.area}>
                <span>
                  <span {...language}>{x.area}</span> {x.right}/{x.total}
                </span>
                <span className="mr-share" aria-hidden="true">
                  <i style={{ inlineSize: `${(100 * x.right) / x.total}%` }} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className={section}>
        <div className="mr-headed">
          <h2>{say(result.missed.length ? "exam.wrong" : "exam.allRight")}</h2>
          <Info label={say("info.open")}>{say("exam.official")}</Info>
        </div>
        <ol className="mr-examwrong">
          {result.missed.map((i) => {
            const q = asked[i]!;
            const words = (places: readonly number[]) => places.map((x) => q.options[x]).join("; ");
            return (
              <li key={nameOfQuestion(q)} value={i + 1}>
                <p {...language}>{q.text}</p>
                <Images of={q} say={say} />
                <p>
                  {s.answers[i]?.length
                    ? say("exam.yours", { answer: words(s.answers[i]) })
                    : say("exam.noAnswer")}
                </p>
                <p>
                  <strong>{say("exam.right", { answer: words(q.right) })}</strong>
                </p>
                {lessonOf(q)}
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
};

/** One question at a time, with its official answer right after it. */
export const ExamPractice = ({
  start,
  asked,
  papers,
  doubtOf,
  onKeep,
  back,
  onBack,
  say,
  language,
}: Look & {
  /** A new sitting of these questions, in the order to ask them. */
  start: Sitting;
  asked: readonly Question[];
  papers: readonly { id: string; title: string; url?: string | undefined }[];
  /** Why the official answer may be wrong. */
  doubtOf: (q: Question) => string | undefined;
  onKeep: (s: Sitting) => void;
  back: string;
  onBack: () => void;
}) => {
  const id = useId();
  const [at, setAt] = useState(0);
  const [chosen, setChosen] = useState<number[]>([]);
  const [told, setTold] = useState(false);
  const [sitting, setSitting] = useState(start);
  const title = useTop(at);
  const q = asked[at];
  if (!q) return <p>{say("exam.gone")}</p>;
  const paper = papers.find((p) => p.id === q.paper);
  const doubt = doubtOf(q);
  const check = () => {
    const next = { ...choosing(sitting, at, chosen), ended: new Date().toISOString() };
    setSitting(next);
    setTold(true);
    // Only what was answered, so that the others do not count as missed.
    const done = next.questions.flatMap((x, i) =>
      next.answers[i] ? [{ x, a: next.answers[i] }] : [],
    );
    onKeep({
      ...next,
      questions: done.map((d) => d.x),
      answers: Object.fromEntries(done.map((d, i) => [i, d.a])),
    });
  };
  const right = isRight({ ...sitting, answers: { [at]: chosen } }, at, q);
  return (
    <div className="mr-sit">
      <button type="button" className="mr-link mr-back" onClick={onBack}>
        {back}
      </button>
      <div className="mr-sitbar">
        <h1 ref={title} tabIndex={-1}>
          {say("exam.number", { number: at + 1, total: asked.length })}
        </h1>
      </div>
      <fieldset disabled={told}>
        <legend {...language}>{q.text}</legend>
        <Images of={q} say={say} />
        {q.right.length > 1 && <p>{say("exam.several")}</p>}
        <ExamOptions
          question={q}
          chosen={chosen}
          name={`${id}${at}`}
          language={language}
          onChoose={setChosen}
        />
      </fieldset>
      <Missing of={q} url={paper?.url} say={say} />
      <div role="status">
        {told && (
          <Notice tone={right ? "good" : "warning"}>
            <strong>{say(right ? "lessonExam.yes" : "lessonExam.no")}</strong>{" "}
            <span>
              {say("lessonExam.official", { answer: q.right.map((x) => q.options[x]).join("; ") })}
            </span>
          </Notice>
        )}
        {told && doubt && <Notice tone="info">{doubt}</Notice>}
      </div>
      <div className="mr-examrow">
        {!told ? (
          <Button kind="primary" disabled={chosen.length === 0} onClick={check}>
            {say("lessonExam.check")}
          </Button>
        ) : at + 1 < asked.length ? (
          <Button
            kind="primary"
            onClick={() => {
              setAt(at + 1);
              setChosen([]);
              setTold(false);
            }}
          >
            {say("lessonExam.next")}
          </Button>
        ) : (
          <Button kind="primary" onClick={onBack}>
            {back}
          </Button>
        )}
      </div>
      <div className="mr-headed">
        <p className="mr-note">
          {say("lessonExam.from")}{" "}
          {paper?.url ? (
            <a href={paper.url} target="_blank" rel="noreferrer">
              {paper.title}
            </a>
          ) : (
            paper?.title
          )}
        </p>
        <Info label={say("info.open")}>{say("exam.official")}</Info>
      </div>
    </div>
  );
};
