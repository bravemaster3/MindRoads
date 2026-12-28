import type { Project } from "@mindroads/engine";
import type { Content, Id } from "@mindroads/format";
import { SkillMap, type SkillStage } from "@mindroads/renderers";
import { Button, Notice } from "@mindroads/ui";
import { useMemo, useState, type CSSProperties } from "react";
import { useT } from "../i18n.tsx";
import { AddSteps } from "./AddSteps.tsx";
import { ChangeAllSection } from "./ChangeAll.tsx";
import { coverColour } from "./Cover.tsx";
import { stepHref } from "./Home.tsx";
import { saveFile } from "./library.ts";
import { resume, useMaker } from "./maker.ts";
import { ReadIn, languageOf, useFollow } from "./Reading.tsx";
import { useReading } from "./asides.ts";
import { doneCount, nextStep, useProgress } from "./progress.ts";
import { RemoveRoadmap, Shorten } from "./ProjectPage.tsx";
import { StepSheet } from "./StepSheet.tsx";

export const RoadmapPage = ({
  content: original,
  project,
}: {
  content: Content;
  /** Only for roadmaps that were made here. */
  project?: Project | undefined;
}) => {
  const { t } = useT();
  const progress = useProgress();
  const { problem } = useMaker();
  const read = useReading(original.roadmap.id);
  const content = useMemo(() => read.content(original), [read, original]);
  const { roadmap, steps } = content;
  const spoken = languageOf(read.layer?.language ?? original.roadmap.language);
  const next = nextStep(content, progress);
  useFollow(original, project, next?.step.id);
  const [open, setOpen] = useState<{ step: Id; topic?: Id | undefined } | null>(null);
  const stages = useMemo((): SkillStage[] => {
    const done = new Set(progress.done[roadmap.id]);
    return roadmap.stages.map((stage) => ({
      id: stage.id,
      title: stage.title,
      steps: stage.stepIds.map((id) => {
        const step = steps[id]!;
        const state = done.has(id) ? "done" : id === next?.step.id ? "next" : "todo";
        return {
          id,
          title: step.title,
          note: t("step.minutes", { count: step.minutes }),
          state,
          stateLabel: t(`lab.map.${state}`),
          topics: step.topics ?? [],
        };
      }),
    }));
  }, [roadmap, steps, progress, next, t]);
  const [done, total] = [doneCount(content, progress), Object.keys(steps).length];
  return (
    <main className="mr-page">
      <a className="mr-back" href="#/">
        {t("road.back")}
      </a>
      <header
        className="mr-roadhead"
        style={{ "--cover": coverColour(roadmap.id) } as CSSProperties}
      >
        <h1 className="mr-display" {...spoken}>
          {roadmap.title}
        </h1>
        <p {...spoken}>{roadmap.summary}</p>
        {next ? (
          <a className="mr-go" href={stepHref(content, next.step.id)}>
            {t(done > 0 ? "road.continue" : "road.start", { title: next.step.title })}
          </a>
        ) : (
          <p className="mr-finished">{t("home.finished")}</p>
        )}
        {done > 0 && next && <p className="mr-finished">{t("home.progress", { done, total })}</p>}
      </header>
      <ReadIn roadmap={roadmap.id} original={roadmap.language} />
      {problem?.project === roadmap.id && (
        <Notice tone="error">
          <p>{t("make.problem", { reason: problem.reason })}</p>
          <Button onClick={resume}>{t("make.again")}</Button>
        </Notice>
      )}
      {project && <Shorten project={project} />}
      {project && <ChangeAllSection project={project} />}
      {project && <AddSteps project={project} />}
      <SkillMap
        stages={stages}
        links={roadmap.links}
        label={t("road.map")}
        onOpen={(step, topic) => setOpen({ step, topic })}
      />
      <aside className="mr-outcomes">
        <h2>{t("road.outcomes")}</h2>
        <ul>
          {roadmap.outcomes.map((o) => (
            <li key={o}>{o}</li>
          ))}
        </ul>
        <Button onClick={() => void saveFile(original)}>{t("road.save")}</Button>
      </aside>
      {project && <RemoveRoadmap id={roadmap.id} />}
      {open && (
        <StepSheet
          road={{ id: roadmap.id, links: roadmap.links, steps }}
          stepId={open.step}
          topicId={open.topic}
          next={next?.step}
          onStep={(step) => setOpen({ step })}
          onClose={() => setOpen(null)}
        />
      )}
    </main>
  );
};
