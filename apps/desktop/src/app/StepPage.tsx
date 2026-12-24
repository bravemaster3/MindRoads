import type { Content, Step } from "@mindroads/format";
import { draftReady, type Project } from "@mindroads/engine";
import { StepView } from "@mindroads/renderers";
import { Button } from "@mindroads/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useT } from "../i18n.tsx";
import { RoadArt, coverColour } from "./Cover.tsx";
import { roadmapHref, stepHref } from "./Home.tsx";
import { finishStep, nextStep, openBlocks, useProgress } from "./progress.ts";
import { StepTools, VersionBar } from "./StepTools.tsx";

/** `?all` opens every block, for the screen tests. */
const everything = new URLSearchParams(location.search).has("all");

const Finished = ({ content, step, more }: { content: Content; step: Step; more: boolean }) => {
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
  const progress = useProgress();
  const { id } = content.roadmap;
  const total = step.blocks.length;
  const known = progress.done[id]?.includes(step.id) ?? false;
  const shown = everything || known ? total : Math.min(total, progress.open[step.id] ?? 1);
  const [finished, setFinished] = useState(false);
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
  }, []);

  const [showNew, setShowNew] = useState(true);
  const draft = project && showNew ? draftReady(project, step.id) : null;
  const sources = useMemo(
    () =>
      draft && project
        ? Object.fromEntries(Object.entries(project.pages).map(([key, x]) => [key, x.source]))
        : content.sources,
    [draft, project, content],
  );
  const goOn = () => {
    openBlocks(id, step.id, shown + 1);
    requestAnimationFrame(() => {
      const block = root.current?.querySelectorAll<HTMLElement>(".mr-block")[shown];
      block?.focus({ preventScroll: true });
      const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
      block?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
    });
  };
  if (finished) return <Finished content={content} step={step} more={more} />;
  return (
    <>
      <div className="mr-bar">
        <a className="mr-back" href={roadmapHref(content)}>
          {t("step.toMap")}
        </a>
        <div
          role="progressbar"
          aria-label={t("step.progress")}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={shown}
        >
          <span style={{ transform: `scaleX(${shown / total})` }} />
        </div>
        {project && (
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
        {project && (
          <VersionBar project={project} step={step} showNew={showNew} onShow={setShowNew} />
        )}
        <StepView step={draft ?? step} sources={sources} look={look} {...(draft ? {} : { shown })}>
          {draft ? null : shown < total ? (
            <Button kind="primary" className="mr-button mr-wide" onClick={goOn}>
              {t("step.goOn")}
            </Button>
          ) : (
            <Button
              kind="primary"
              className="mr-button mr-wide"
              onClick={() => {
                finishStep(id, step.id);
                setFinished(true);
              }}
            >
              {t("step.finish")}
            </Button>
          )}
        </StepView>
        {project && <StepTools project={project} step={step} />}
      </main>
    </>
  );
};
