import { plannedSteps, type Project } from "@mindroads/engine";
import type { Content, Id } from "@mindroads/format";
import { SkillMap, type SkillStage } from "@mindroads/renderers";
import { Button, Info, Notice, coverColour } from "@mindroads/ui";
import { useMemo, useState, type CSSProperties } from "react";
import { Speaking, useT } from "../i18n.tsx";
import { ExamCard } from "./ExamPage.tsx";
import { roadmapHref, stepHref } from "./Home.tsx";
import { saveFile } from "./library.ts";
import { resume, useChangeable, useMaker } from "./maker.ts";
import { ReadIn, languageOf, useFollow } from "./Reading.tsx";
import { useReading, useWords } from "./asides.ts";
import { doneCount, nextStep, useProgress } from "./progress.ts";
import { aloneChecks } from "./review.ts";
import { ShareRoadmap } from "./ShareRoadmap.tsx";
import { RoadTitle } from "./RoadTitle.tsx";
import { RoadmapTools } from "./RoadmapTools.tsx";
import { RemoveRoadmap, Shorten } from "./ProjectPage.tsx";
import { numbersOf } from "./next.ts";
import { StepSheet } from "./StepSheet.tsx";
import { WishesCard } from "./WishesPage.tsx";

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
  const changeable = useChangeable(original, project);
  const read = useReading(original.roadmap.id);
  const content = useMemo(() => read.content(original), [read, original]);
  const words = useWords(original.roadmap.id, original.roadmap.language);
  const own = words.t;
  const { roadmap, steps } = content;
  const spoken = languageOf(read.layer?.language ?? original.roadmap.language);
  const next = nextStep(content, progress);
  useFollow(original, project, next?.step.id);
  const [open, setOpen] = useState<{ step: Id; topic?: Id | undefined } | null>(null);
  const numbers = useMemo(
    () => numbersOf(original, project && plannedSteps(project)),
    [original, project],
  );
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
          number: numbers.get(id)!,
          note: own("step.minutes", { count: step.minutes }),
          state,
          stateLabel: own(`lab.map.${state}`),
          topics: step.topics ?? [],
        };
      }),
    }));
  }, [roadmap, steps, progress, next, own, numbers]);
  const checks = useMemo(() => aloneChecks(content, progress), [content, progress]);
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
        <RoadTitle title={roadmap.title} project={changeable} spoken={spoken} />
        <p {...spoken}>{roadmap.summary}</p>
        {next ? (
          <a className="mr-go" href={stepHref(content, next.step.id)}>
            {own(done > 0 ? "road.continue" : "road.start", { title: next.step.title })}
          </a>
        ) : (
          <p className="mr-finished">{own("home.finished")}</p>
        )}
        {done > 0 && next && <p className="mr-finished">{own("home.progress", { done, total })}</p>}
      </header>
      <ReadIn
        roadmap={roadmap.id}
        original={roadmap.language}
        whole={read.whole(original, project)}
      />
      {problem?.project === roadmap.id && (
        <Notice tone="error">
          <p>{t("make.problem", { reason: problem.reason })}</p>
          <Button onClick={resume}>{t("make.again")}</Button>
        </Notice>
      )}
      {project && <Shorten project={project} />}
      {changeable && <RoadmapTools project={changeable} />}
      <WishesCard roadmap={original.roadmap.id} />
      <SkillMap
        stages={stages}
        links={roadmap.links}
        label={own("road.map")}
        onOpen={(step, topic) => setOpen({ step, topic })}
      />
      <ExamCard roadmap={original.roadmap.id} project={project} />
      {checks.length > 0 && (
        <section className="mr-card-plain" {...spoken}>
          <div className="mr-headed">
            <h2>{own("alone.title")}</h2>
            <Info label={own("info.open")}>{own("alone.what")}</Info>
          </div>
          <ul className="mr-checks">
            {checks.map((c) => (
              <li key={c.id}>
                <a href={`${roadmapHref(content)}/alone/${c.id}`}>{c.title}</a>
                {c.last && <small>{own("alone.last", { ...c.last })}</small>}
              </li>
            ))}
          </ul>
        </section>
      )}
      <aside className="mr-outcomes">
        <h2 {...spoken}>{own("road.outcomes")}</h2>
        <ul {...spoken}>
          {roadmap.outcomes.map((o) => (
            <li key={o}>{o}</li>
          ))}
        </ul>
        <Button onClick={() => void saveFile(original)}>{t("road.save")}</Button>
        <ShareRoadmap content={original} />
      </aside>
      {project && <RemoveRoadmap id={roadmap.id} original={project.opened !== undefined} />}
      {open && (
        <Speaking words={words}>
          <StepSheet
            road={{ id: roadmap.id, links: roadmap.links, steps, numbers }}
            stepId={open.step}
            topicId={open.topic}
            next={next?.step}
            onStep={(step) => setOpen({ step })}
            onClose={() => setOpen(null)}
          />
        </Speaking>
      )}
    </main>
  );
};
