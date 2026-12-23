import { RoadmapFileError, type Content } from "@mindroads/format";
import { Notice } from "@mindroads/ui";
import { useRef, useState, type CSSProperties } from "react";
import { useT } from "../i18n.tsx";
import { RoadArt, coverColour } from "./Cover.tsx";
import { openFile, type Entry } from "./library.ts";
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
  const all = entries.map((e) => e.content);
  const unfinished = all.filter((c) => nextStep(c, progress));
  const current = unfinished.find((c) => c.roadmap.id === progress.last) ?? unfinished[0];
  const begun = all.some((c) => doneCount(c, progress) > 0) || progress.last !== undefined;
  return (
    <main className="mr-page">
      <h1 className="mr-display">{t(begun ? "home.titleBack" : "home.title")}</h1>
      {current && <Hero content={current} />}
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
        {all.map((c) => (
          <Card key={c.roadmap.id} content={c} />
        ))}
      </ul>
    </main>
  );
};
