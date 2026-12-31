import { codeOf, lessonsFor, plannedSteps, withKeys, type Project } from "@mindroads/engine";
import type { Content, Id } from "@mindroads/format";
import {
  historyOf,
  mixOf,
  nameOfQuestion,
  newSitting,
  resultOf,
  type Sitting,
} from "@mindroads/learning";
import { ExamResult, ExamSitting } from "@mindroads/renderers";
import { Button, Info } from "@mindroads/ui";
import { useId, useMemo, useState } from "react";
import { inDesktopApp } from "../host.ts";
import { useT } from "../i18n.tsx";
import { AskForm, useAsk } from "./Ask.tsx";
import { dropSitting, keepSitting, useExams } from "./exams.ts";
import { useProjectOf } from "./maker.ts";
import {
  addPapers,
  dropPaper,
  questionsOf,
  usePictures,
  type OwnPaper,
  type Question,
} from "./papers.ts";
import { SortTool } from "./SortTool.tsx";
import { useSortings } from "./sortings.ts";
import { languageOf } from "./Reading.tsx";

const examHref = (roadmap: Id, sitting?: Id) =>
  `#/road/${roadmap}/exam${sitting ? `/${sitting}` : ""}`;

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
  changeable,
}: {
  roadmap: Id;
  papers: OwnPaper[];
  sittings: Sitting[];
  find: Map<string, Question>;
  /** Papers whose pictures are still to come. */
  fetching: number;
  /** The roadmap whose lessons can have questions. */
  changeable: Project | undefined;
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
  const open = sittings.filter((s) => !s.ended && !s.lesson);
  const done = sittings.filter((s) => s.ended && !s.lesson).reverse();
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
      {changeable && all.length > 0 && <SortTool project={changeable} questions={all} />}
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
  const { t, locale } = useT();
  const sortings = useSortings();
  const made = useProjectOf(content, project);
  const changeable = made && plannedSteps(made).length > 0 ? made : undefined;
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
  const planned = useMemo(() => (project ? lessonsFor(project) : new Map<string, Id>()), [project]);
  if (!loaded) return null;
  const shared = { asked, say: t, language };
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
          changeable={changeable}
        />
      ) : !sitting ? (
        <p>{t("exam.gone")}</p>
      ) : sitting.ended ? (
        <ExamResult
          sitting={sitting}
          locale={locale}
          areaOf={(q) => papers.find((p) => p.id === q.paper)?.areas[q.at]}
          lessonOf={(q) => {
            // Sorted one by one is nearer than what was planned for the whole subject.
            const home = sortings[roadmap]?.homes[codeOf({ ...q, options: [...q.options] })];
            const lesson = home ? home.lessons[0] : planned.get(nameOfQuestion(q));
            const step = lesson && content?.steps[lesson];
            return (
              step && (
                <a href={`#/road/${roadmap}/${step.id}`}>
                  {t("exam.lesson", { title: step.title })}
                </a>
              )
            );
          }}
          {...shared}
        />
      ) : (
        <ExamSitting
          sitting={sitting}
          urlOf={(paper) => papers.find((p) => p.id === paper)?.url}
          onKeep={(s) => keepSitting(roadmap, s)}
          {...shared}
        />
      )}
    </main>
  );
};
