import type { Content, Step } from "@mindroads/format";
import { draftReady, type Project } from "@mindroads/engine";
import { StepTest, StepView, isQuestion, type TestResult } from "@mindroads/renderers";
import { Button } from "@mindroads/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useT } from "../i18n.tsx";
import { RoadArt, coverColour } from "./Cover.tsx";
import { roadmapHref, stepHref } from "./Home.tsx";
import { finishStep, nextStep, openStep, useProgress } from "./progress.ts";
import { StepTools, VersionBar } from "./StepTools.tsx";

/** `?all` shows the lesson and the questions together, for the screen tests. */
const everything = new URLSearchParams(location.search).has("all");

const Finished = ({
  content,
  step,
  more,
  result,
}: {
  content: Content;
  step: Step;
  more: boolean;
  result: TestResult | null;
}) => {
  const { t } = useT();
  const next = nextStep(content, useProgress());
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
        {t(next || more ? "step.finished" : "step.finishedAll")}
      </h1>
      <p>{t("step.canNow", { goal: next || more ? step.goal : content.roadmap.title })}</p>
      {result && <p>{t("test.result", { ...result })}</p>}
      {!next && more && <p>{t("make.nextWaits")}</p>}
      {next && (
        <a className="mr-go" href={stepHref(content, next.step.id)}>
          {t("step.next", { title: next.step.title })}
        </a>
      )}
      <a className="mr-plain" href={roadmapHref(content)}>
        {t("step.toMap")}
      </a>
    </main>
  );
};

export const StepPage = ({
  content,
  step,
  dark,
  more,
  project,
}: {
  content: Content;
  step: Step;
  dark: boolean;
  /** Other steps are still to be written. */
  more: boolean;
  /** Only for roadmaps that were made here. */
  project?: Project | undefined;
}) => {
  const { t, locale } = useT();
  const { id } = content.roadmap;
  const [phase, setPhase] = useState<"learn" | "test" | "finished">("learn");
  const [result, setResult] = useState<TestResult | null>(null);
  const questions = step.blocks.filter(isQuestion).length;
  const [drawn, setDrawn] = useState<Record<string, string | null>>({});
  const root = useRef<HTMLDivElement>(null);
  const onVisual = useCallback(
    (block: string, error: string | null) => setDrawn((d) => ({ ...d, [block]: error })),
    [],
  );
  const look = useMemo(() => ({ dark, locale, say: t, onVisual }), [dark, locale, t, onVisual]);
  // In braces: newer browsers return a promise here, and React would take it for a clean-up.
  useEffect(() => {
    window.scrollTo(0, 0);
    openStep(id, step.id);
  }, [id, step.id]);

  const [showNew, setShowNew] = useState(true);
  const draft = project && showNew ? draftReady(project, step.id) : null;
  const sources = useMemo(
    () =>
      draft && project
        ? Object.fromEntries(Object.entries(project.pages).map(([key, x]) => [key, x.source]))
        : content.sources,
    [draft, project, content],
  );
  const finish = (score: TestResult | null) => {
    finishStep(id, step.id);
    setResult(score);
    setPhase("finished");
  };
  const go = (to: "learn" | "test") => {
    setPhase(to);
    window.scrollTo(0, 0);
  };
  if (phase === "finished")
    return <Finished content={content} step={step} more={more} result={result} />;
  return (
    <>
      <div className="mr-bar">
        <a className="mr-back" href={roadmapHref(content)}>
          {t("step.toMap")}
        </a>
        {project && phase === "learn" && (
          <Button
            kind="quiet"
            onClick={() => {
              const tools = document.getElementById("change");
              tools?.scrollIntoView({ block: "start" });
              tools?.focus({ preventScroll: true });
            }}
          >
            {t("change.open")}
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
          <StepTest step={step} look={look} onDone={finish} onBack={() => go("learn")} />
        ) : (
          <>
            {project && (
              <VersionBar project={project} step={step} showNew={showNew} onShow={setShowNew} />
            )}
            <StepView
              step={draft ?? step}
              sources={sources}
              look={look}
              whole={everything || draft !== null}
            >
              {draft ? null : questions > 0 ? (
                <div className="mr-totest">
                  <h2>{t("test.title")}</h2>
                  <p>{t("test.intro", { count: questions })}</p>
                  <div className="mr-actions">
                    <Button kind="primary" className="mr-button mr-wide" onClick={() => go("test")}>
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
            {project && <StepTools project={project} step={step} />}
          </>
        )}
      </main>
    </>
  );
};
