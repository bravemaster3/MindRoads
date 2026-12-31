import {
  isFinished,
  isReady,
  isWithAssistant,
  plannedSteps,
  type Project,
} from "@mindroads/engine";
import { RoadmapFileError, type Content } from "@mindroads/format";
import { minutesOf, todayOf } from "@mindroads/learning";
import { Notice, Stations, coverColour } from "@mindroads/ui";
import { useMemo, useRef, useState, type CSSProperties } from "react";
import { inDesktopApp } from "../host.ts";
import { useT } from "../i18n.tsx";
import { RoadArt } from "./Cover.tsx";
import { openFile, type Entry } from "./library.ts";
import { useNames, useReading } from "./asides.ts";
import { useMaker } from "./maker.ts";
import { useCourses } from "./review.ts";
import { doneCount, nextStep, useProgress } from "./progress.ts";

const cover = (content: Content) =>
  ({ "--cover": coverColour(content.roadmap.id) }) as CSSProperties;
export const roadmapHref = (c: Content) => `#/road/${c.roadmap.id}`;
export const stepHref = (c: Content, step: string) => `#/road/${c.roadmap.id}/${step}`;

const Hero = ({ content }: { content: Content }) => {
  const { t } = useT();
  const progress = useProgress();
  const next = nextStep(content, progress);
  const started = doneCount(content, progress) > 0 || progress.last === content.roadmap.id;
  if (!next) return null;
  return (
    <section className="mr-hero" style={cover(content)}>
      <div>
        <p>{content.roadmap.title}</p>
        <h2>{next.step.title}</h2>
        <a className="mr-go" href={stepHref(content, next.step.id)}>
          {t(started ? "home.continue" : "home.start", { minutes: next.step.minutes })}
        </a>
      </div>
      <RoadArt content={content} />
    </section>
  );
};

const Card = ({ content }: { content: Content }) => {
  const { t } = useT();
  const { roadmap, steps } = content;
  const progress = useProgress();
  const [done, total] = [doneCount(content, progress), Object.keys(steps).length];
  return (
    <li className="mr-card" style={cover(content)}>
      <div className="mr-cover">
        <RoadArt content={content} />
      </div>
      <h3>
        <a href={roadmapHref(content)}>{roadmap.title}</a>
      </h3>
      <p>{roadmap.summary}</p>
      <p className="mr-meta">
        {done === total
          ? t("home.finished")
          : done > 0
            ? t("home.progress", { done, total })
            : t("home.length", { total, hours: roadmap.estimatedHours })}
      </p>
    </li>
  );
};

/** What comes back today. Nothing is said about days that were missed. */
const Review = ({ entries }: { entries: Entry[] }) => {
  const { t } = useT();
  const { habits } = useProgress();
  const courses = useCourses(entries);
  const { now, later, next } = todayOf(courses, habits.minutes, new Date());
  if (now.length === 0 && later === 0 && !next) return null;
  return (
    <section className="mr-card-plain mr-today">
      <h2>{t("review.title")}</h2>
      <p>
        {now.length > 0
          ? t("review.today", { count: now.length, minutes: minutesOf(now.length) })
          : t("review.nothing")}
      </p>
      <a className={now.length > 0 ? "mr-go" : "mr-plain"} href="#/review">
        {t(now.length > 0 ? "review.start" : "review.look")}
      </a>
    </section>
  );
};

/** The question that starts everything. */
const Ask = () => {
  const { t } = useT();
  const [topic, setTopic] = useState("");
  return (
    <form
      className="mr-ask"
      onSubmit={(e) => {
        e.preventDefault();
        location.hash = `#/new/${encodeURIComponent(topic.trim())}`;
      }}
    >
      <label htmlFor="ask">{t("home.ask")}</label>
      <div>
        <input
          id="ask"
          type="text"
          required
          maxLength={2000}
          value={topic}
          placeholder={t("home.askExample")}
          onChange={(e) => setTopic(e.target.value)}
        />
        <button type="submit" className="mr-go">
          {t("home.make")}
        </button>
      </div>
    </form>
  );
};

/** A roadmap that is still being made. */
const MakingCard = ({ project: original }: { project: Project }) => {
  const { t } = useT();
  const project = useReading(original.id).project(original);
  const { running } = useMaker();
  const progress = useProgress();
  const steps = plannedSteps(project);
  const ready = steps.filter((s) => isReady(project, s.id)).length;
  const planned = project.stages?.every((s) => s.steps) ?? false;
  return (
    <li className="mr-card" style={{ "--cover": coverColour(project.id) } as CSSProperties}>
      <div className="mr-cover">
        <Stations
          id={project.id}
          count={steps.length || 5}
          done={progress.done[project.id]?.length ?? 0}
        />
      </div>
      <h3>
        <a href={`#/road/${project.id}`}>{project.scope?.title ?? project.request.topic}</a>
      </h3>
      <p>{project.scope?.summary}</p>
      <p className="mr-meta">
        {project.approved
          ? t("make.count", { done: ready, total: steps.length })
          : planned
            ? t("make.cardReview")
            : t(
                isWithAssistant(project)
                  ? "make.cardAssistant"
                  : running === project.id
                    ? "make.cardPlanning"
                    : "make.cardPaused",
              )}
      </p>
    </li>
  );
};

export const Home = ({ entries }: { entries: Entry[] }) => {
  const { t } = useT();
  const progress = useProgress();
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<RoadmapFileError["problem"] | null>(null);
  const open = async (file: File | undefined) => {
    if (!file) return;
    setProblem(null);
    try {
      location.hash = roadmapHref(await openFile(file));
    } catch (error) {
      setProblem(error instanceof RoadmapFileError ? error.problem : "damaged");
    }
  };
  const { projects } = useMaker();
  const making = projects.filter((p) => !isFinished(p));
  const originals = useMemo(() => entries.map((e) => e.content), [entries]);
  const all = useNames(originals);
  const unfinished = all.filter((c) => nextStep(c, progress));
  const current = unfinished.find((c) => c.roadmap.id === progress.last) ?? unfinished[0];
  const begun = all.some((c) => doneCount(c, progress) > 0) || progress.last !== undefined;
  return (
    <main className="mr-page">
      <h1 className="mr-display">{t(begun ? "home.titleBack" : "home.title")}</h1>
      {inDesktopApp && <Ask />}
      {current && <Hero content={current} />}
      <Review entries={entries} />
      <div className="mr-row">
        <h2>{t("home.roadmaps")}</h2>
        <button
          type="button"
          className="mr-button"
          data-kind="secondary"
          onClick={() => input.current?.click()}
        >
          {t("home.open")}
        </button>
        <input
          ref={input}
          type="file"
          accept=".mindroad"
          hidden
          aria-label={t("home.open")}
          onChange={(e) => {
            void open(e.currentTarget.files?.[0]);
            // The same file can be chosen again.
            e.currentTarget.value = "";
          }}
        />
      </div>
      {problem && <Notice tone="error">{t(`file.${problem}`)}</Notice>}
      <ul className="mr-cards">
        {making.map((p) => (
          <MakingCard key={p.id} project={p} />
        ))}
        {all
          .filter((c) => !making.some((p) => p.id === c.roadmap.id))
          .map((c) => (
            <Card key={c.roadmap.id} content={c} />
          ))}
      </ul>
      {inDesktopApp && (
        <p className="mr-note">
          <a className="mr-link" href="#/updates">
            {t("update.title")}
          </a>
        </p>
      )}
    </main>
  );
};
