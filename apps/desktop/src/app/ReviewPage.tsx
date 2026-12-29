import type { Content } from "@mindroads/format";
import { changed, confidenceOf, minutesOf, todayOf } from "@mindroads/learning";
import { StepTest, type Question } from "@mindroads/renderers";
import { Button, Info } from "@mindroads/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { useT } from "../i18n.tsx";
import { useStepIn, useWords } from "./asides.ts";
import { ChooseHelp, RULES } from "./HelpStyle.tsx";
import { roadmapHref } from "./Home.tsx";
import type { Entry } from "./library.ts";
import {
  REVIEW_MINUTES,
  answered,
  keepAlone,
  learnerOf,
  setHabits,
  useProgress,
} from "./progress.ts";
import { languageOf } from "./Reading.tsx";
import { aloneChecks, useCourses } from "./review.ts";

/** Questions from any lessons, each in the language that its roadmap is read in. */
const useQuestions = (entries: readonly Entry[]) => {
  const stepIn = useStepIn();
  const progress = useProgress();
  return (wanted: readonly { roadmap: string; step: string; block: string }[]) =>
    wanted.flatMap((w): (Question & { roadmap: string; step: string })[] => {
      const content = entries.find((e) => e.content.roadmap.id === w.roadmap)?.content;
      const original = content?.steps[w.step];
      if (!content || !original) return [];
      const { step, language } = stepIn(w.roadmap, original);
      const block = step.blocks.find((b) => b.id === w.block);
      if (block?.type !== "practice") return [];
      const times = learnerOf(progress, w.roadmap).answers.filter((a) => a.block === w.block);
      return [
        {
          roadmap: w.roadmap,
          step: w.step,
          block: { ...block, exercise: changed(block.exercise, `${w.block} ${times.length}`) },
          claims: step.claims,
          from: { title: step.title, href: `#/road/${w.roadmap}/${w.step}` },
          language: languageOf(language ?? content.roadmap.language),
        },
      ];
    });
};

/** How often somebody was right, for each degree of being sure. Few answers say nothing. */
const ENOUGH = 5;
const Confidence = () => {
  const { t } = useT();
  const { learners } = useProgress();
  const rows = confidenceOf(Object.values(learners)).filter((r) => r.total >= ENOUGH);
  if (rows.length === 0) return null;
  return (
    <section className="mr-card-plain">
      <h2>{t("sure.title")}</h2>
      <ul className="mr-sureness">
        {rows.map((r) => (
          <li key={r.sure}>
            <span>{t(`sure.${r.sure}Row`, { right: r.right, total: r.total })}</span>
            <span className="mr-share" aria-hidden="true">
              <i style={{ inlineSize: `${(100 * r.right) / r.total}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
};

const Settings = () => {
  const { t } = useT();
  const { minutes } = useProgress().habits;
  return (
    <section className="mr-card-plain">
      <h2>{t("review.settings")}</h2>
      <h3 id="review-minutes">{t("review.minutes")}</h3>
      <div className="mr-switch" role="group" aria-labelledby="review-minutes">
        {REVIEW_MINUTES.map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={m === minutes}
            onClick={() => setHabits({ minutes: m })}
          >
            {t("review.minutesEach", { minutes: m })}
          </button>
        ))}
      </div>
      <ChooseHelp />
    </section>
  );
};

/** More than the time of today, for somebody who wants it. */
const MORE = 5;
export const ReviewPage = ({ entries, dark }: { entries: Entry[]; dark: boolean }) => {
  const { t, locale } = useT();
  const { habits } = useProgress();
  const courses = useCourses(entries);
  const [extra, setExtra] = useState(0);
  const today = todayOf(courses, habits.minutes + extra, new Date());
  const questionsOf = useQuestions(entries);
  const [running, setRunning] = useState<ReturnType<typeof questionsOf> | null>(null);
  const [finished, setFinished] = useState(false);
  const look = useMemo(() => ({ dark, locale, say: t }), [dark, locale, t]);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!finished) return;
    window.scrollTo(0, 0);
    heading.current?.focus();
  }, [finished]);
  if (running)
    return (
      <main className="mr-reader">
        <StepTest
          questions={running}
          look={look}
          help={RULES[habits.help]}
          words={{
            allRight: t("review.allRight"),
            missed: t("review.missed"),
            finish: t("review.finish"),
          }}
          onAnswer={(q, answer) => {
            const { roadmap, step } = q as (typeof running)[number];
            answered(roadmap, { ...answer, step, block: q.block.id, during: "review" });
          }}
          onDone={() => {
            setRunning(null);
            setFinished(true);
            setExtra(0);
          }}
        />
      </main>
    );
  const count = today.now.length;
  const day = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long" });
  return (
    <main className="mr-page">
      <a className="mr-back" href="#/">
        {t("road.back")}
      </a>
      <div className="mr-headed">
        <h1 ref={heading} tabIndex={-1} className="mr-display">
          {t(finished ? "review.done" : "review.title")}
        </h1>
        <Info label={t("info.open")}>{t("review.how")}</Info>
      </div>
      {count > 0 ? (
        <>
          <p>{t("review.today", { count, minutes: minutesOf(count) })}</p>
          {today.later > 0 && <p>{t("review.later", { count: today.later })}</p>}
          <button
            type="button"
            className="mr-go mr-start"
            onClick={() => setRunning(questionsOf(today.now))}
          >
            {t("review.start")}
          </button>
        </>
      ) : today.later > 0 ? (
        <>
          <p>{t("review.enough", { count: today.later })}</p>
          <div>
            <Button onClick={() => setExtra(extra + MORE)}>{t("review.more")}</Button>
          </div>
        </>
      ) : (
        <p>
          {today.next
            ? t("review.nextOn", { day: day.format(today.next) })
            : t("review.nothingYet")}
        </p>
      )}
      <Confidence />
      <Settings />
    </main>
  );
};

/** At the end of a stage: the same kind of questions, and nobody helps. */
export const AlonePage = ({
  content,
  stage,
  dark,
}: {
  content: Content;
  stage: string;
  dark: boolean;
}) => {
  const progress = useProgress();
  const roadmap = content.roadmap.id;
  const { t, locale } = useWords(roadmap, content.roadmap.language);
  const entries = useMemo(() => [{ content, own: true }], [content]);
  const questionsOf = useQuestions(entries);
  const check = aloneChecks(content, progress).find((c) => c.id === stage);
  const [running, setRunning] = useState<ReturnType<typeof questionsOf> | null>(null);
  const look = useMemo(() => ({ dark, locale, say: t }), [dark, locale, t]);
  return (
    <main className={running ? "mr-reader" : "mr-page"}>
      {running ? (
        <StepTest
          questions={running}
          look={look}
          help={RULES.alone}
          words={{
            allRight: t("alone.allRight"),
            missed: t("alone.missed"),
            finish: t("step.toMap"),
          }}
          onAnswer={(q, answer) => {
            const { step } = q as (typeof running)[number];
            answered(roadmap, { ...answer, step, block: q.block.id, during: "alone" });
          }}
          onDone={(result) => {
            keepAlone(roadmap, stage, result);
            location.hash = roadmapHref(content);
          }}
        />
      ) : (
        <>
          <a className="mr-back" href={roadmapHref(content)}>
            {t("step.toMap")}
          </a>
          <h1 className="mr-display">{t("alone.title")}</h1>
          {check ? (
            <>
              <p>{t("alone.intro", { stage: check.title, count: check.questions.length })}</p>
              <button
                type="button"
                className="mr-go mr-start"
                onClick={() =>
                  setRunning(questionsOf(check.questions.map((q) => ({ ...q, roadmap }))))
                }
              >
                {t("alone.start")}
              </button>
            </>
          ) : (
            <p>{t("alone.notYet")}</p>
          )}
        </>
      )}
    </main>
  );
};
