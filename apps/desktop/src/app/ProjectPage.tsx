import {
  canGoOn,
  giveMaterials,
  isReady,
  isRevisionReady,
  isWithAssistant,
  nextJob,
  planAgain,
  planBefore,
  plannedSteps,
  renameStep,
  rewriteAll,
  tryAgain,
  withoutStep,
  type Job,
  type PlannedStep,
  type Project,
  worthRewriting,
} from "@mindroads/engine";
import type { Id } from "@mindroads/format";
import type { Translator } from "@mindroads/i18n";
import { SkillMap, type SkillStage } from "@mindroads/renderers";
import { askedToWait } from "@mindroads/retrieval";
import { Button, Notice, coverColour } from "@mindroads/ui";
import { useMemo, useState, type CSSProperties } from "react";
import { Speaking, useT } from "../i18n.tsx";
import { AskForm, useAsk } from "./Ask.tsx";
import { Rules } from "./ChangeAll.tsx";
import { ExamCard } from "./ExamPage.tsx";
import { edit, minutesLeft, pause, removeProject, run, useMaker, writeNext } from "./maker.ts";
import { nextOf, useProgress } from "./progress.ts";
import { StepSheet } from "./StepSheet.tsx";
import { RoadTitle } from "./RoadTitle.tsx";
import { RoadmapTools } from "./RoadmapTools.tsx";
import { nameOf, useModels } from "./models.ts";
import { ReadIn, languageOf, useFollow } from "./Reading.tsx";
import { useReading, useWords } from "./asides.ts";
import { WithAssistant } from "./WithAssistant.tsx";
import { givenWords, Working } from "./Working.tsx";

export const RemoveRoadmap = ({
  id,
  original = false,
}: {
  id: Id;
  /** It came from elsewhere, so only the changes go. */
  original?: boolean;
}) => {
  const { t } = useT();
  const [sure, setSure] = useState(false);
  const title = original ? "make.undo" : "make.remove";
  if (!sure) return <Button onClick={() => setSure(true)}>{t(title)}</Button>;
  return (
    <div className="mr-sure" role="group" aria-label={t(title)}>
      <p>{t(original ? "make.undoSure" : "make.removeSure")}</p>
      <Button
        kind="primary"
        onClick={() => void removeProject(id).then(() => (location.hash = "#/"))}
      >
        {t(original ? "make.undoYes" : "make.removeYes")}
      </Button>
      <Button autoFocus onClick={() => setSure(false)}>
        {t(original ? "make.undoNo" : "make.removeNo")}
      </Button>
    </div>
  );
};

const PlanTools = ({ project, step }: { project: Project; step: PlannedStep }) => {
  const { t } = useT();
  const [title, setTitle] = useState(step.title);
  return (
    <form
      className="mr-form"
      onSubmit={(e) => {
        e.preventDefault();
        void edit(project.id, (p) => renameStep(p, step.id, title));
      }}
    >
      <label className="mr-field">
        {t("make.name")}
        <input
          type="text"
          required
          maxLength={120}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <div className="mr-sheet-actions">
        <Button type="submit" disabled={title.trim() === step.title || !title.trim()}>
          {t("make.rename")}
        </Button>
        {plannedSteps(project).length > 1 && (
          <Button onClick={() => void edit(project.id, (p) => withoutStep(p, step.id))}>
            {t("make.removeStep")}
          </Button>
        )}
      </div>
    </form>
  );
};

/** Another model can take over at any point. What is written stays. */
const WrittenBy = ({ project }: { project: Project }) => {
  const { t } = useT();
  const { installed } = useModels();
  if (installed.length < 2 || !installed.includes(project.model)) return null;
  return (
    <label className="mr-field">
      {t("new.model")}
      <select
        value={project.model}
        onChange={(e) => {
          const file = e.target.value;
          void edit(project.id, (p) => ({ ...p, model: file }));
        }}
      >
        {installed.map((m) => (
          <option key={m} value={m}>
            {nameOf(m)}
          </option>
        ))}
      </select>
    </label>
  );
};

/** Lessons from before may be long, or have pictures of another subject. One press mends them all. */
export const Shorten = ({ project }: { project: Project }) => {
  const { t } = useT();
  const waits = Object.values(project.wishes).filter((w) => w.auto && !w.failed).length;
  const old = worthRewriting(project);
  if (waits > 0) return <Notice tone="info">{t("short.working", { count: waits })}</Notice>;
  if (!old) return null;
  return (
    <Notice tone="info">
      <p>{t(old.reason === "long" ? "short.offer" : "again.offer", { count: old.ids.length })}</p>
      <Button
        kind="primary"
        onClick={() => void edit(project.id, rewriteAll).then(() => run(project.id))}
      >
        {t(old.reason === "long" ? "short.go" : "again.go")}
      </Button>
    </Notice>
  );
};

/** The plan can be changed by saying what should be different. */
const PlanWish = ({ project }: { project: Project }) => {
  const { t } = useT();
  const ask = useAsk();
  return (
    <AskForm
      ask={ask}
      label={t("plan.wish")}
      placeholder={t("plan.wishExample")}
      submit={t("plan.again")}
      kind="plain"
      onSend={(words, given) =>
        void edit(project.id, (p) => planAgain(giveMaterials(p, given), words)).then(() =>
          run(project.id),
        )
      }
    >
      {project.earlierPlan && (
        <Button onClick={() => void edit(project.id, planBefore)}>{t("plan.before")}</Button>
      )}
    </AskForm>
  );
};

const NONE: readonly Id[] = [];
const mapOf = (
  project: Project,
  finished: readonly Id[],
  next: Id | undefined,
  working: Id | null,
  t: Translator["t"],
): SkillStage[] => {
  const order = plannedSteps(project).map((s) => s.id);
  return (project.stages ?? [])
    .filter((stage) => stage.steps?.length)
    .map((stage) => ({
      id: stage.id,
      title: stage.title,
      steps: stage.steps!.map((s) => {
        const state = finished.includes(s.id)
          ? "done"
          : project.approved && !isReady(project, s.id)
            ? "waiting"
            : s.id === next
              ? "next"
              : "todo";
        return {
          id: s.id,
          title: s.title,
          number: order.indexOf(s.id) + 1,
          note:
            s.id === working
              ? t("make.now")
              : project.failed[s.id]
                ? t("make.failedStep")
                : t("step.minutes", { count: s.minutes }),
          state,
          stateLabel: t(`lab.map.${state}`),
          topics: s.topics,
        };
      }),
    }));
};

const linksOf = (project: Project) =>
  plannedSteps(project).flatMap((s) =>
    s.needs.map((from) => ({ from, to: s.id, kind: "requires" as const })),
  );

/** By itself, because the map measures its lines again only when something on it changed. */
const LiveMap = ({
  project,
  finished,
  next,
  working,
  onOpen,
}: {
  project: Project;
  finished: readonly Id[];
  next: Id | undefined;
  working: Id | null;
  onOpen: (step: Id, topic?: Id) => void;
}) => {
  const { t } = useT();
  const stages = useMemo(
    () => mapOf(project, finished, next, working, t),
    [project, finished, next, working, t],
  );
  const links = useMemo(() => linksOf(project), [project]);
  return <SkillMap stages={stages} links={links} label={t("road.map")} onOpen={onOpen} />;
};

/** A roadmap while it is being made: the plan to look over, then a map that fills. */
export const ProjectPage = ({ project: original }: { project: Project }) => {
  const { t } = useT();
  const maker = useMaker();
  const progress = useProgress();
  const [open, setOpen] = useState<{ step: Id; topic?: Id | undefined } | null>(null);
  const read = useReading(original.id);
  const words = useWords(original.id, original.request.language);
  const spoken = languageOf(read.layer?.language ?? original.request.language);
  const project = useMemo(() => read.project(original), [read, original]);
  const { id, scope, stages, approved, trouble } = project;
  const running = maker.running === id && !maker.aside;
  const job = running ? maker.job : null;
  const steps = plannedSteps(project);
  const planned = stages?.every((s) => s.steps !== null) ?? false;
  const working = job && "step" in job ? job.step : null;
  const ready = steps.filter((s) => isReady(project, s.id));
  const finished = progress.done[id] ?? NONE;
  const next = nextOf(id, ready, progress);
  useFollow(maker.contents[id], original, next?.id);
  const failed = Object.keys(project.failed).length;
  const left = minutesLeft(maker, project);
  const doing = (j: Job): string => {
    switch (j.kind) {
      case "scope":
        return t("make.scope");
      case "search":
        return t("make.search", { query: j.query, number: j.done + 1, total: j.total });
      case "stages":
        return t("make.stages");
      case "steps":
        return t("make.steps", { number: j.stage + 1, total: j.total });
      case "extend":
        return t("add.working");
      case "digest":
      case "gather":
        return givenWords(t, j)!;
      case "replan":
        return t("replan.working");
      default:
        return t(`make.${j.kind}`, { title: steps.find((s) => s.id === j.step)?.title ?? "" });
    }
  };
  const road = {
    id,
    links: linksOf(project),
    steps: Object.fromEntries(steps.map((s) => [s.id, s])),
    numbers: new Map(steps.map((s, i) => [s.id, i + 1])),
  };
  const goOn = (act: (p: Project) => Project = (p) => p, first = false) =>
    void edit(id, act).then(() => run(id, first));
  /** Another roadmap is being written, and this one comes after it. */
  const inLine = !running && maker.running !== null && canGoOn(project);
  const other = maker.projects.find((p) => p.id === maker.running);
  /** Nothing is written until the learner has chosen between two plans. */
  const deciding = isRevisionReady(project) && nextJob(project) === null;
  /** Their own assistant makes it, so nothing here is paused or in line. */
  const theirs = isWithAssistant(project);
  const opened = open && road.steps[open.step];
  return (
    <main className="mr-page">
      <a className="mr-back" href="#/">
        {t("road.back")}
      </a>
      <header className="mr-roadhead" style={{ "--cover": coverColour(id) } as CSSProperties}>
        <RoadTitle
          title={scope?.title ?? project.request.topic}
          project={original}
          spoken={spoken}
        />
        {scope && <p {...spoken}>{scope.summary}</p>}
        {approved && next && (
          <a className="mr-go" href={`#/road/${id}/${next.id}`}>
            {words.t(finished.length > 0 ? "road.continue" : "road.start", { title: next.title })}
          </a>
        )}
        {planned && !approved && (
          <button
            type="button"
            className="mr-go"
            onClick={() => goOn((p) => ({ ...p, approved: true }))}
          >
            {t("make.approve", { count: steps.length })}
          </button>
        )}
      </header>
      <section className="mr-making" aria-label={t("make.state")}>
        <div role="status">
          {job ? (
            <p className="mr-now">{doing(job)}</p>
          ) : planned && !approved ? (
            <p>{t("make.review")}</p>
          ) : (
            !trouble &&
            !theirs &&
            !running && (
              <p>
                {inLine
                  ? maker.aside
                    ? t("lang.first")
                    : t("make.inLine", {
                        title: other?.scope?.title ?? other?.request.topic ?? "",
                      })
                  : t(deciding ? "replan.decide" : "make.paused")}
              </p>
            )
          )}
          {approved && (
            <p>
              {t("make.count", { done: ready.length, total: steps.length })}
              {running && left !== null && ` ${t("make.left", { minutes: left })}`}
            </p>
          )}
        </div>
        {job && <Working job={job} />}
        {approved && (
          <span className="mr-meter" aria-hidden="true">
            <span style={{ transform: `scaleX(${ready.length / steps.length})` }} />
          </span>
        )}
        {inLine && !maker.aside && (
          <Button kind="primary" onClick={() => void run(id, true)}>
            {t("make.before")}
          </Button>
        )}
        {(running || inLine) && <Button onClick={() => void pause(id)}>{t("make.pause")}</Button>}
        {theirs && <WithAssistant project={project} />}
        {!running && !theirs && !inLine && !trouble && !deciding && !(planned && !approved) && (
          <Button kind="primary" onClick={() => goOn(failed ? tryAgain : undefined)}>
            {t(failed && failed + ready.length === steps.length ? "make.again" : "make.goOn")}
          </Button>
        )}
      </section>
      {maker.problem?.project === id && (
        <Notice tone="error">{t("make.problem", { reason: maker.problem.reason })}</Notice>
      )}
      {failed > 0 && <Notice tone="warning">{t("make.failed", { count: failed })}</Notice>}
      {trouble && (
        <Notice tone="error">
          <p>{t(`make.trouble.${askedToWait(trouble.message) ? "busy" : trouble.kind}`)}</p>
          {trouble.kind !== "refused" && (
            <div className="mr-sheet-actions">
              <Button kind="primary" onClick={() => goOn(tryAgain)}>
                {t("make.again")}
              </Button>
              {trouble.kind === "offline" && (
                <Button onClick={() => goOn((p) => ({ ...tryAgain(p), withoutSources: true }))}>
                  {t("make.without")}
                </Button>
              )}
            </div>
          )}
        </Notice>
      )}
      {approved && (
        <ReadIn
          roadmap={id}
          original={project.request.language}
          whole={read.whole(maker.contents[id] ?? null, original)}
        />
      )}
      <Shorten project={project} />
      {!running && !theirs && <WrittenBy project={project} />}
      {planned && !approved && <Rules project={project} />}
      {planned && !approved && <PlanWish key={id} project={project} />}
      {planned && <ExamCard roadmap={id} project={original} />}
      {planned && !theirs && <RoadmapTools key={`tools-${id}`} project={project} />}
      {steps.length > 0 && (
        <LiveMap
          project={project}
          finished={finished}
          next={next?.id}
          working={working}
          onOpen={(step, topic) => setOpen({ step, topic })}
        />
      )}
      {scope && (
        <aside className="mr-outcomes" {...spoken}>
          <h2>{words.t("road.outcomes")}</h2>
          <ul>
            {scope.outcomes.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        </aside>
      )}
      <RemoveRoadmap id={id} />
      {open && opened && (
        <Speaking words={words}>
          <StepSheet
            road={road}
            stepId={open.step}
            topicId={open.topic}
            next={next}
            onStep={(step) => setOpen({ step })}
            onClose={() => setOpen(null)}
          >
            {isReady(project, open.step) ? undefined : !approved ? (
              planned && (
                <>
                  <p>{t("make.outline")}</p>
                  <Button
                    kind="primary"
                    onClick={() => {
                      const first = open.step;
                      setOpen(null);
                      goOn((p) => ({ ...p, approved: true, first }), true);
                    }}
                  >
                    {t("make.startHere")}
                  </Button>
                  {!theirs && <p>{t("make.startHereNote")}</p>}
                  <PlanTools
                    key={open.step}
                    project={project}
                    step={plannedSteps(original).find((s) => s.id === open.step)!}
                  />
                </>
              )
            ) : open.step === working ? (
              <>
                <p>{t("make.now")}</p>
                {job && <Working job={job} />}
              </>
            ) : project.first === open.step ? (
              <p>{t("make.isNext")}</p>
            ) : (
              <>
                <p>{t("make.outline")}</p>
                <Button
                  kind="primary"
                  onClick={() => void writeNext(id, open.step).then(() => run(id, true))}
                >
                  {t("make.writeNext")}
                </Button>
              </>
            )}
          </StepSheet>
        </Speaking>
      )}
    </main>
  );
};
