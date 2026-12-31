import type { Content, Id, Step } from "@mindroads/format";
import {
  canGoOn,
  draftReady,
  isWithAssistant,
  plannedSteps,
  type Project,
} from "@mindroads/engine";
import { StepTest, StepView, isQuestion, type TestResult } from "@mindroads/renderers";
import { Button, Way, coverColour } from "@mindroads/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Speaking, useT } from "../i18n.tsx";
import { RoadArt } from "./Cover.tsx";
import { roadmapHref, stepHref } from "./Home.tsx";
import { useChangeable, writeNext } from "./maker.ts";
import { following, nextAfter, numbersOf } from "./next.ts";
import { ChooseHelp, RULES } from "./HelpStyle.tsx";
import { answered, finishStep, openStep, stopsOf, useProgress } from "./progress.ts";
import { aloneChecks } from "./review.ts";
import { ReadIn, languageOf, useFollow, useCompare, useSnippets } from "./Reading.tsx";
import { useClickIn, useReading, useWords } from "./asides.ts";
import { LessonExam, LessonExamCard } from "./LessonExam.tsx";
import { LookedAt } from "./LookedAt.tsx";
import { StepTools, VersionBar } from "./StepTools.tsx";
import { WordBox } from "./WordBox.tsx";

/** `?all` shows the lesson and the questions together, for the screen tests. */
const everything = new URLSearchParams(location.search).has("all");

/** The step with the next number, and the one to read meanwhile when that is not written yet. */
const nextOf = (content: Content, step: Step, project: Project | undefined) => {
  const written = stopsOf(content);
  const plan = project ? plannedSteps(project) : written;
  const next = following(plan, step.id);
  if (!next || content.steps[next.id]) return { next, waits: undefined };
  const later = plan.slice(plan.indexOf(next)).find((s) => content.steps[s.id]);
  return { next: later, waits: next };
};

/** At the end of a lesson, so that nobody has to look for the way on the map. */
const Onward = ({
  content,
  step,
  project,
}: {
  content: Content;
  step: Step;
  project: Project | undefined;
}) => {
  const { t } = useT();
  const { next } = nextOf(content, step, project);
  const isDone = useProgress().done[content.roadmap.id]?.includes(step.id);
  const stops = stopsOf(content);
  const numbers = numbersOf(content, project && plannedSteps(project));
  const named = (s: { id: Id; title: string }) => `${numbers.get(s.id)}. ${s.title}`;
  const before = stops[stops.findIndex((s) => s.id === step.id) - 1];
  if (!next && !before) return null;
  return (
    <nav className="mr-onward" aria-label={t("step.onward")}>
      {before && (
        <a
          className="mr-plain"
          href={stepHref(content, before.id)}
          aria-label={t("step.before", { title: named(before) })}
        >
          <Way to="before" title={named(before)} word={t("step.beforeWord")} />
        </a>
      )}
      {next && (
        <a
          className={isDone ? "mr-go" : "mr-plain"}
          href={stepHref(content, next.id)}
          aria-label={t("step.next", { title: named(next) })}
        >
          <Way to="next" title={named(next)} word={t("step.nextWord")} />
        </a>
      )}
    </nav>
  );
};

const Finished = ({
  content,
  step,
  project,
  result,
  onExam,
}: {
  content: Content;
  step: Step;
  project: Project | undefined;
  result: TestResult | null;
  onExam: () => void;
}) => {
  const { t } = useT();
  const { next, waits } = nextOf(content, step, project);
  const progress = useProgress();
  const numbers = numbersOf(content, project && plannedSteps(project));
  const named = (s: { id: Id; title: string }) => `${numbers.get(s.id)}. ${s.title}`;
  // After the last one, what was left out on the way.
  const left =
    (next ?? waits)
      ? undefined
      : nextAfter(stopsOf(content), new Set(progress.done[content.roadmap.id]), step.id);
  const more = next ?? waits ?? left;
  const stage = content.roadmap.stages.find((s) => s.stepIds.includes(step.id));
  const check = aloneChecks(content, progress).find((c) => c.id === stage?.id && !c.last);
  // The step that the learner wants now is written before the others.
  const [road, wanted] = [project?.id, waits && !project?.failed[waits.id] ? waits.id : undefined];
  useEffect(() => {
    if (road && wanted) void writeNext(road, wanted);
  }, [road, wanted]);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus();
  }, []);
  return (
    <main
      className="mr-done"
      style={{ "--cover": coverColour(content.roadmap.id) } as React.CSSProperties}
    >
      <RoadArt content={content} />
      <h1 ref={heading} tabIndex={-1} className="mr-display">
        {t(more ? "step.finished" : "step.finishedAll")}
      </h1>
      <p>{t("step.canNow", { goal: more ? step.goal : content.roadmap.title })}</p>
      {result && <p>{t("test.result", { ...result })}</p>}
      <div role="status">
        {waits && project && (
          <p>
            {t(
              (canGoOn(project) || isWithAssistant(project)) && !project.failed[waits.id]
                ? "make.nextWaits"
                : "make.nextStopped",
              { title: waits.title },
            )}
          </p>
        )}
      </div>
      <LessonExamCard
        roadmap={content.roadmap.id}
        step={step.id}
        project={project}
        onOpen={onExam}
      />
      {next && (
        <a className="mr-go" href={stepHref(content, next.id)}>
          {t(waits ? "step.meanwhile" : "step.next", { title: named(next) })}
        </a>
      )}
      {left && (
        <a className="mr-go" href={stepHref(content, left.id)}>
          {t("road.continue", { title: named(left) })}
        </a>
      )}
      {check && (
        <a className="mr-plain" href={`${roadmapHref(content)}/alone/${check.id}`}>
          {t("alone.offer", { stage: check.title })}
        </a>
      )}
      <a className="mr-plain" href={roadmapHref(content)}>
        {t("step.toMap")}
      </a>
    </main>
  );
};

export const StepPage = ({
  content: original,
  step,
  dark,
  project: made,
}: {
  content: Content;
  step: Step;
  dark: boolean;
  /** Only for roadmaps that were made here. */
  project?: Project | undefined;
}) => {
  const { t: app, locale: appLocale } = useT();
  const { id } = original.roadmap;
  const words = useWords(id, original.roadmap.language);
  const { t, locale } = words;
  const read = useReading(id);
  const content = useMemo(() => read.content(original), [read, original]);
  const project = useMemo(() => made && read.project(made), [read, made]);
  const changeable = useChangeable(original, made);
  const translated = useMemo(() => read.step(step), [read, step]);
  const after = nextOf(original, step, made).next?.id;
  useFollow(original, made, step.id, after);
  const own = original.roadmap.language;
  const [phase, setPhase] = useState<"learn" | "test" | "exam" | "finished">("learn");
  const [result, setResult] = useState<TestResult | null>(null);
  const questions = step.blocks.filter(isQuestion).length;
  const [drawn, setDrawn] = useState<Record<string, string | null>>({});
  const root = useRef<HTMLDivElement>(null);
  const onVisual = useCallback(
    (block: string, error: string | null) => setDrawn((d) => ({ ...d, [block]: error })),
    [],
  );
  const spoken = (translated && read.language) || own;
  const snippet = useSnippets(id, `${original.roadmap.title}, ${step.title}`, spoken);
  // What is wrong is said in the language of the app, which the learner knows best.
  const compare = useCompare(id, translated ?? step, appLocale);
  const click = useClickIn(id, own);
  const number = useMemo(
    () => numbersOf(original, made && plannedSteps(made)).get(step.id),
    [original, made, step.id],
  );
  const look = useMemo(
    () => ({
      number,
      dark,
      locale,
      say: t,
      onVisual,
      snippet,
      compare,
      language: languageOf(spoken),
    }),
    [number, dark, locale, t, onVisual, snippet, compare, spoken],
  );
  // In braces: newer browsers return a promise here, and React would take it for a clean-up.
  useEffect(() => {
    window.scrollTo(0, 0);
    openStep(id, step.id);
  }, [id, step.id]);

  const [showNew, setShowNew] = useState(true);
  const draft = made && showNew ? draftReady(made, step.id) : null;
  /** A test goes on in the language it began in, also when a translation comes meanwhile. */
  const [test, setTest] = useState<Step | null>(null);
  const lesson = translated ?? step;
  const { help } = useProgress().habits;
  const asked = useMemo(
    () =>
      (test ?? lesson).blocks
        .filter(isQuestion)
        .map((block) => ({ block, claims: (test ?? lesson).claims })),
    [test, lesson],
  );
  const sources = useMemo(
    () =>
      draft && made
        ? Object.fromEntries(Object.entries(made.pages).map(([key, x]) => [key, x.source]))
        : content.sources,
    [draft, made, content],
  );
  const finish = (score: TestResult | null) => {
    finishStep(id, step.id);
    setResult(score);
    setPhase("finished");
  };
  const go = (to: "learn" | "test" | "exam") => {
    setTest(to === "test" ? lesson : null);
    setPhase(to);
    window.scrollTo(0, 0);
  };
  if (phase === "finished")
    return (
      <Speaking words={words}>
        <Finished
          content={content}
          step={lesson}
          project={project}
          result={result}
          onExam={() => go("exam")}
        />
      </Speaking>
    );
  return (
    <>
      <div className="mr-bar">
        <a className="mr-back" href={roadmapHref(content)}>
          {app("step.toMap")}
        </a>
        {changeable && phase === "learn" && (
          <Button
            kind="quiet"
            onClick={() => {
              const tools = document.getElementById("change");
              tools?.scrollIntoView({ block: "start" });
              tools?.focus({ preventScroll: true });
            }}
          >
            {app("change.open")}
          </Button>
        )}
      </div>
      <main
        ref={root}
        className="mr-reader"
        data-drawn={Object.values(drawn).filter((e) => e === null).length}
        data-failed={JSON.stringify(Object.values(drawn).filter((e) => e !== null))}
      >
        {phase === "test" ? (
          <Speaking words={words}>
            <StepTest
              questions={asked}
              look={look}
              help={RULES[help]}
              words={{
                allRight: t("test.allRight"),
                missed: t("test.missed"),
                finish: t("test.finish"),
              }}
              onAnswer={({ block }, answer) =>
                answered(id, { ...answer, step: step.id, block: block.id, during: "test" })
              }
              onDone={finish}
              onBack={() => go("learn")}
            />
          </Speaking>
        ) : phase === "exam" ? (
          // The questions stay in the language of the exam.
          <LessonExam
            roadmap={id}
            step={step}
            project={made}
            language={languageOf(own)}
            onBack={() => go("learn")}
          />
        ) : (
          <>
            <ReadIn
              roadmap={id}
              original={own}
              step={step}
              whole={translated !== null}
              problemHere
            />
            {made && <LookedAt project={made} step={step} />}
            {made && (
              <VersionBar project={made} step={step} showNew={showNew} onShow={setShowNew} />
            )}
            <Speaking words={words}>
              <StepView
                step={(draft && (read.step(draft) ?? draft)) ?? lesson}
                sources={sources}
                look={look}
                whole={everything || draft !== null}
              >
                {draft ? null : questions > 0 ? (
                  <div className="mr-totest">
                    <h2>{t("test.title")}</h2>
                    <p>{t("test.intro", { count: questions })}</p>
                    <ChooseHelp />
                    <div className="mr-actions">
                      <Button
                        kind="primary"
                        className="mr-button mr-wide"
                        onClick={() => go("test")}
                      >
                        {t("test.start")}
                      </Button>
                      <Button onClick={() => finish(null)}>{t("test.without")}</Button>
                    </div>
                  </div>
                ) : (
                  <Button kind="primary" className="mr-button mr-wide" onClick={() => finish(null)}>
                    {t("step.finish")}
                  </Button>
                )}
              </StepView>
              {!draft && (
                <LessonExamCard
                  roadmap={id}
                  step={step.id}
                  project={made}
                  onOpen={() => go("exam")}
                />
              )}
              {!draft && <Onward content={content} step={lesson} project={project} />}
            </Speaking>
            {click.to && (
              <WordBox
                key={`${step.id} ${spoken}`}
                roadmap={id}
                step={step.id}
                // Until the translation is there, the lesson stands in its own language.
                from={translated || !read.language ? click.from : own}
                to={click.to}
                about={`${original.roadmap.title}, ${step.title}`}
              />
            )}
            {changeable && <StepTools project={changeable} step={step} />}
          </>
        )}
      </main>
    </>
  );
};
