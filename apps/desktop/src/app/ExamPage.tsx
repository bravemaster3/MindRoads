import { lessonsFor, withKeys, type Project } from "@mindroads/engine";
import type { Content, Id } from "@mindroads/format";
import {
  choosing,
  historyOf,
  isClosed,
  marking,
  mixOf,
  nameOfQuestion,
  newSitting,
  resultOf,
  type Sitting,
} from "@mindroads/learning";
import { Button, Info, Notice } from "@mindroads/ui";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { inDesktopApp } from "../host.ts";
import { useT } from "../i18n.tsx";
import { AskForm, useAsk } from "./Ask.tsx";
import {
  addPapers,
  dropPaper,
  dropSitting,
  keepSitting,
  useExams,
  usePictures,
  type OwnPaper,
  type OwnQuestion,
} from "./exams.ts";
import { languageOf } from "./Reading.tsx";

type Question = OwnQuestion & { paper: Id };
const examHref = (roadmap: Id, sitting?: Id) =>
  `#/road/${roadmap}/exam${sitting ? `/${sitting}` : ""}`;
const questionsOf = (papers: readonly OwnPaper[]): Question[] =>
  papers.flatMap((p) => p.questions.map((q) => ({ ...q, paper: p.id })));

/** On the page of a roadmap. */
export const ExamCard = ({ roadmap, project }: { roadmap: Id; project?: Project | undefined }) => {
  const { t } = useT();
  const { papers } = useExams(roadmap, project);
  if (!inDesktopApp) return null;
  const count = questionsOf(papers).length;
  return (
    <section className="mr-card-plain mr-examcard">
      <h2>{t("exam.title")}</h2>
      <p>{count > 0 ? t("exam.have", { count }) : t("exam.none")}</p>
      <a
        className="mr-button"
        data-kind={count > 0 ? "primary" : "secondary"}
        href={examHref(roadmap)}
      >
        {t(count > 0 ? "exam.open" : "exam.openAdd")}
      </a>
    </section>
  );
};

/** From the paper itself. Nothing but the picture was cut out, so no answer is on it. */
const Images = ({ of: { images = [] } }: { of: Question }) => {
  const { t } = useT();
  if (images.length === 0) return null;
  return (
    <div className="mr-examimages">
      {images.map((src, i) => (
        <img key={i} src={src} alt={t("exam.image", { number: i + 1, total: images.length })} />
      ))}
    </div>
  );
};

const PACES = [null, 1, 1.5, 2, 3] as const;
const SIZES = [10, 20, 40, 80, 140];
/** Shorter papers often ask about one text that has to be read first. */
const OWN_FEET = 20;

const Choose = ({
  roadmap,
  papers,
  sittings,
  find,
  fetching,
}: {
  roadmap: Id;
  papers: OwnPaper[];
  sittings: Sitting[];
  find: Map<string, Question>;
  /** Papers whose pictures are still to come. */
  fetching: number;
}) => {
  const { t, locale } = useT();
  const have = useMemo(() => new Set(papers.flatMap((p) => p.url ?? [])), [papers]);
  const ask = useAsk("", { holds: true, have });
  const paceId = useId();
  const [pace, setPace] = useState<(typeof PACES)[number]>(1.5);
  const [added, setAdded] = useState<number | null>(null);
  const history = useMemo(() => historyOf(sittings, (x) => find.get(x)), [sittings, find]);
  const all = useMemo(() => [...find.values()], [find]);
  const long = papers.filter((p) => p.questions.length >= OWN_FEET);
  const pool = questionsOf(long.length ? long : papers).filter((q) => !q.picture || q.images);
  const cases = new Set(pool.map((q) => `${q.paper} ${q.opens}`)).size;
  const sizes = [...SIZES.filter((n) => n < cases), ...(cases <= SIZES.at(-1)! ? [cases] : [140])];
  const [size, setSize] = useState(20);
  const count = sizes.includes(size) ? size : sizes.at(-1)!;
  const missed = all.filter((q) => history.get(nameOfQuestion(q)) === false);
  const begin = (name: string, questions: readonly Question[]) => {
    const minutes = pace === null ? null : pace * questions.length;
    const sitting = newSitting(name, questions, minutes, new Date());
    keepSitting(roadmap, sitting);
    location.hash = examHref(roadmap, sitting.id);
  };
  const number = (x: number) => x.toLocaleString(locale);
  const day = (at: string) => new Date(at).toLocaleDateString(locale, { dateStyle: "medium" });
  const open = sittings.filter((s) => !s.ended);
  const done = sittings.filter((s) => s.ended).reverse();
  const scoreOf = (s: Sitting) =>
    resultOf(
      s,
      s.questions.map((q) => find.get(nameOfQuestion(q))),
      () => undefined,
    );
  return (
    <>
      <div className="mr-headed">
        <h1 className="mr-display">{t("exam.title")}</h1>
        <Info label={t("info.open")}>{t("exam.how")}</Info>
      </div>
      {open.length > 0 && (
        <section className="mr-card-plain">
          <h2>{t("exam.goOn")}</h2>
          <ul className="mr-exams">
            {open.map((s) => (
              <li key={s.id}>
                <a href={examHref(roadmap, s.id)}>{t("exam.goOnOne", { name: s.name })}</a>
                <small>
                  {t("exam.at", {
                    done: Object.values(s.answers).filter((x) => x.length).length,
                    total: s.questions.length,
                  })}
                </small>
                <button
                  type="button"
                  className="mr-link"
                  aria-label={t("exam.dropOne", { name: s.name })}
                  onClick={() => dropSitting(roadmap, s.id)}
                >
                  {t("exam.drop")}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {all.length > 0 && (
        <section className="mr-card-plain">
          <div className="mr-examrow">
            <div className="mr-field">
              <span className="mr-headed">
                <label htmlFor={paceId}>{t("exam.pace")}</label>
                <Info label={t("info.open")}>{t("exam.paceHow")}</Info>
              </span>
              <select
                id={paceId}
                value={String(pace)}
                onChange={(e) => setPace(PACES.find((p) => String(p) === e.target.value) ?? null)}
              >
                {PACES.map((p) => (
                  <option key={String(p)} value={String(p)}>
                    {p === null ? t("exam.paceNone") : t("exam.paceEach", { minutes: number(p) })}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {pool.length > 0 && (
            <>
              <div className="mr-headed">
                <h2>{t("exam.mix")}</h2>
                <Info label={t("info.open")}>{t("exam.mixHow")}</Info>
              </div>
              <div className="mr-examrow">
                <label className="mr-field">
                  {t("exam.count")}
                  <select value={count} onChange={(e) => setSize(Number(e.target.value))}>
                    {sizes.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
                <Button
                  kind="primary"
                  aria-label={t("exam.startOne", { title: t("exam.mix") })}
                  onClick={() => begin(t("exam.mix"), mixOf(pool, count, history))}
                >
                  {t("exam.start")}
                </Button>
                {missed.length > 0 && (
                  <Button
                    onClick={() =>
                      begin(t("exam.missedName"), mixOf(missed, SIZES.at(-1)!, history))
                    }
                  >
                    {t("exam.missedOnes", { count: missed.length })}
                  </Button>
                )}
              </div>
            </>
          )}
          <h2>{t("exam.papers")}</h2>
          <div role="status">
            {fetching > 0 && <p className="mr-note">{t("exam.fetching", { count: fetching })}</p>}
          </div>
          <ul className="mr-exams">
            {papers.map((p) => {
              const last = done.find(
                (s) =>
                  s.questions.length === p.questions.length &&
                  s.questions.every((q) => q.paper === p.id),
              );
              const total = p.questions.length;
              return (
                <li key={p.id}>
                  <strong>{p.title}</strong>
                  <small>
                    {total === 0
                      ? t("exam.useless")
                      : [
                          total < p.total
                            ? t("exam.some", { count: total, total: p.total })
                            : t("exam.of", { count: total }),
                          ...(pace === null
                            ? []
                            : [t("exam.minutes", { minutes: number(Math.round(pace * total)) })]),
                          ...(last ? [t("exam.last", { right: scoreOf(last).right, total })] : []),
                        ].join(" · ")}
                  </small>
                  {total > 0 && (
                    <Button
                      aria-label={t("exam.startOne", { title: p.title })}
                      onClick={() =>
                        begin(
                          p.title,
                          p.questions.map((q) => ({ ...q, paper: p.id })),
                        )
                      }
                    >
                      {t("exam.start")}
                    </Button>
                  )}
                  {p.added && (
                    <button
                      type="button"
                      className="mr-link"
                      aria-label={t("links.removeOne", { title: p.title })}
                      onClick={() => dropPaper(p.id)}
                    >
                      {t("exam.remove")}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {done.length > 0 && (
        <section className="mr-card-plain">
          <h2>{t("exam.results")}</h2>
          <ul className="mr-exams">
            {done.map((s) => {
              const { right, total } = scoreOf(s);
              return (
                <li key={s.id}>
                  <a href={examHref(roadmap, s.id)}>{s.name}</a>
                  <small>
                    {day(s.at)} · {t("exam.score", { right, total })}
                  </small>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <section className="mr-card-plain">
        <div className="mr-headed">
          <h2>{t("exam.add")}</h2>
          <Info label={t("info.open")}>{t("exam.addHow")}</Info>
        </div>
        <AskForm
          ask={ask}
          label={t("exam.addWhat")}
          submit={t("exam.addGo")}
          kind="plain"
          onSend={(_, given) => {
            const fresh = withKeys(given.filter((m) => !m.url || !have.has(m.url)));
            addPapers(roadmap, fresh);
            setAdded(fresh.length);
          }}
        />
        <div role="status">
          {added !== null && (
            <p>
              {t("exam.adding", {
                count: questionsOf(added ? papers.filter((p) => p.added).slice(-added) : []).length,
              })}
            </p>
          )}
        </div>
      </section>
    </>
  );
};

const clock = (seconds: number) => {
  const s = Math.max(0, Math.round(seconds));
  const [h, m] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60)];
  const two = (x: number) => String(x).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
};
const SAVE_EACH = 15;

const Sit = ({
  roadmap,
  sitting: saved,
  asked,
  papers,
  language,
}: {
  roadmap: Id;
  sitting: Sitting;
  asked: (Question | undefined)[];
  papers: OwnPaper[];
  language: ReturnType<typeof languageOf>;
}) => {
  const { t } = useT();
  const id = useId();
  const [s, setS] = useState(saved);
  const now = useRef(s);
  const [at, setAt] = useState(saved.reached);
  const [sure, setSure] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const put = (next: Sitting, save = true) => {
    now.current = next;
    setS(next);
    if (save) keepSitting(roadmap, next);
  };
  const go = (to: number) => {
    setSure(false);
    setAt(to);
    put({ ...now.current, reached: Math.max(now.current.reached, to) });
    // The next question begins at the top, also for who listens to the page.
    requestAnimationFrame(() => {
      window.scrollTo(0, 0);
      title.current?.focus({ preventScroll: true });
    });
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
      if (!now.current.ended) keepSitting(roadmap, now.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one clock for the whole exam
  }, [roadmap]);
  const q = asked[at];
  const total = s.questions.length;
  const chosen = s.answers[at] ?? [];
  const closed = isClosed(s, at, asked);
  const several = (q?.right.length ?? 0) > 1;
  const url = papers.find((p) => p.id === q?.paper)?.url;
  const empty = s.questions.filter((_, i) => !s.answers[i]?.length).length;
  return (
    <div className="mr-sit">
      <div className="mr-sitbar">
        <h1 ref={title} tabIndex={-1}>
          {t("exam.number", { number: at + 1, total })}
        </h1>
        {s.limit !== null && (
          <span role="timer" data-late={s.limit - s.spent < 300 || undefined}>
            {t("exam.left", { time: clock(s.limit - s.spent) })}
          </span>
        )}
      </div>
      {q ? (
        <fieldset disabled={closed}>
          <legend {...language}>{q.text}</legend>
          <Images of={q} />
          {several && <p>{t("exam.several")}</p>}
          <div className="mr-examoptions" {...language}>
            {q.options.map((option, i) => (
              <label key={option}>
                <input
                  type={several ? "checkbox" : "radio"}
                  name={`${id}${at}`}
                  checked={chosen.includes(i)}
                  onChange={() =>
                    put(
                      choosing(
                        now.current,
                        at,
                        several
                          ? chosen.includes(i)
                            ? chosen.filter((x) => x !== i)
                            : [...chosen, i]
                          : [i],
                      ),
                    )
                  }
                />
                <span>{option}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <p>{t("exam.gone")}</p>
      )}
      {closed && <p className="mr-note">{t("exam.closed")}</p>}
      {q?.picture && !q.images && (
        <Notice tone="info">
          {t("exam.picture")}{" "}
          {url && (
            <a href={url} target="_blank" rel="noreferrer">
              {t("exam.paper")}
            </a>
          )}
        </Notice>
      )}
      <div className="mr-examrow">
        <Button disabled={at === 0} onClick={() => go(at - 1)}>
          <span aria-hidden="true">{"\u2190"} </span>
          {t("exam.before")}
        </Button>
        {at + 1 < total && (
          <Button kind="primary" onClick={() => go(at + 1)}>
            {t("exam.next")}
            <span aria-hidden="true"> {"\u2192"}</span>
          </Button>
        )}
        <label className="mr-examcheck">
          <input
            type="checkbox"
            checked={s.marked.includes(at)}
            onChange={() => put(marking(now.current, at))}
          />
          {t("exam.mark")}
        </label>
        <Button kind={at + 1 === total ? "primary" : "quiet"} onClick={() => setSure(true)}>
          {t("exam.handIn")}
        </Button>
      </div>
      {sure && (
        <div className="mr-sure" role="group" aria-label={t("exam.handIn")}>
          <p>{t("exam.sure", { count: empty })}</p>
          <Button kind="primary" onClick={end}>
            {t("exam.sureYes")}
          </Button>
          <Button autoFocus onClick={() => setSure(false)}>
            {t("exam.sureNo")}
          </Button>
        </div>
      )}
      <details className="mr-examall">
        <summary>{t("exam.all")}</summary>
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
                  aria-label={`${i + 1}, ${t(state)}${mark ? `, ${t("exam.stateMark")}` : ""}`}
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

const Result = ({
  sitting: s,
  asked,
  papers,
  project,
  content,
  roadmap,
  language,
}: {
  sitting: Sitting;
  asked: (Question | undefined)[];
  papers: OwnPaper[];
  project: Project | undefined;
  content: Content | undefined;
  roadmap: Id;
  language: ReturnType<typeof languageOf>;
}) => {
  const { t, locale } = useT();
  const lessons = useMemo(() => (project ? lessonsFor(project) : new Map<string, Id>()), [project]);
  const result = resultOf(s, asked, (i) => {
    const q = asked[i];
    return q && papers.find((p) => p.id === q.paper)?.areas[q.at];
  });
  const minutes = Math.max(1, Math.round(s.spent / 60)).toLocaleString(locale);
  return (
    <>
      <h1 className="mr-display">
        {t("exam.score", { right: result.right, total: result.total })}
      </h1>
      <p>
        <strong>{s.name}</strong>{" "}
        {s.limit !== null && s.spent >= s.limit ? t("exam.takenLate") : t("exam.took", { minutes })}
      </p>
      {result.areas.length > 1 && (
        <section className="mr-card-plain">
          <h2>{t("exam.areas")}</h2>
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
      <section className="mr-card-plain">
        <div className="mr-headed">
          <h2>{t(result.missed.length ? "exam.wrong" : "exam.allRight")}</h2>
          <Info label={t("info.open")}>{t("exam.official")}</Info>
        </div>
        <ol className="mr-examwrong">
          {result.missed.map((i) => {
            const q = asked[i]!;
            const words = (places: readonly number[]) => places.map((x) => q.options[x]).join("; ");
            const lesson = lessons.get(nameOfQuestion(q));
            const step = lesson && content?.steps[lesson];
            return (
              <li key={nameOfQuestion(q)} value={i + 1}>
                <p {...language}>{q.text}</p>
                <Images of={q} />
                <p>
                  {s.answers[i]?.length
                    ? t("exam.yours", { answer: words(s.answers[i]) })
                    : t("exam.noAnswer")}
                </p>
                <p>
                  <strong>{t("exam.right", { answer: words(q.right) })}</strong>
                </p>
                {step && (
                  <a href={`#/road/${roadmap}/${step.id}`}>
                    {t("exam.lesson", { title: step.title })}
                  </a>
                )}
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
};

/** Old exams of a roadmap, sat again: a whole paper, or a mix of several. */
export const ExamPage = ({
  roadmap,
  sitting: id,
  project,
  content,
}: {
  roadmap: Id;
  sitting: Id | undefined;
  project: Project | undefined;
  content: Content | undefined;
}) => {
  const { t } = useT();
  const { loaded, papers, sittings } = useExams(roadmap, project);
  const fetching = usePictures(roadmap, project);
  const find = useMemo(
    () => new Map(questionsOf(papers).map((q) => [nameOfQuestion(q), q])),
    [papers],
  );
  const sitting = sittings.find((s) => s.id === id);
  const asked = useMemo(
    () => (sitting?.questions ?? []).map((q) => find.get(nameOfQuestion(q))),
    [sitting?.questions, find],
  );
  const language = languageOf(content?.roadmap.language ?? project?.request.language ?? "en");
  if (!loaded) return null;
  const shared = { roadmap, asked, papers, language };
  return (
    <main className="mr-page mr-exampage">
      <a className="mr-back" href={id ? examHref(roadmap) : `#/road/${roadmap}`}>
        {t(id ? "exam.back" : "step.toMap")}
      </a>
      {!id ? (
        <Choose
          roadmap={roadmap}
          papers={papers}
          sittings={sittings}
          find={find}
          fetching={fetching}
        />
      ) : !sitting ? (
        <p>{t("exam.gone")}</p>
      ) : sitting.ended ? (
        <Result sitting={sitting} project={project} content={content} {...shared} />
      ) : (
        <Sit sitting={sitting} {...shared} />
      )}
    </main>
  );
};
