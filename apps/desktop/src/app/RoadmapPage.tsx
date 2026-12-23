import type { Content } from "@mindroads/format";
import { TransitMap, type Station, type Track } from "@mindroads/renderers";
import { Button, StationMark, lineColour } from "@mindroads/ui";
import { useMemo, type CSSProperties } from "react";
import { useT } from "../i18n.tsx";
import { useWide } from "../theme.ts";
import { coverColour } from "./Cover.tsx";
import { stepHref } from "./Home.tsx";
import { saveFile, stepsInOrder } from "./library.ts";
import { doneCount, nextStep, useProgress } from "./progress.ts";

export const RoadmapPage = ({ content }: { content: Content }) => {
  const { t } = useT();
  const wide = useWide();
  const progress = useProgress();
  const { roadmap, steps } = content;
  const next = nextStep(content, progress);
  const [stations, tracks] = useMemo((): [Station[], Track[]] => {
    const done = new Set(progress.done[roadmap.id]);
    return [
      stepsInOrder(content).map(({ step, stage }) => {
        const state = done.has(step.id) ? "done" : step.id === next?.step.id ? "next" : "todo";
        return {
          id: step.id,
          title: step.title,
          stage,
          state,
          stateLabel: t(`lab.map.${state}`),
          href: stepHref(content, step.id),
        };
      }),
      roadmap.links.map(({ from, to }) => ({ from, to })),
    ];
  }, [content, roadmap, progress, next, t]);
  const byId = new Map(stations.map((s) => [s.id, s]));
  const done = doneCount(content, progress);
  return (
    <main className="mr-page">
      <a className="mr-back" href="#/">
        {t("road.back")}
      </a>
      <header
        className="mr-roadhead"
        style={{ "--cover": coverColour(roadmap.id) } as CSSProperties}
      >
        <h1 className="mr-display">{roadmap.title}</h1>
        <p>{roadmap.summary}</p>
        {next ? (
          <a className="mr-go" href={stepHref(content, next.step.id)}>
            {t(done > 0 ? "road.continue" : "road.start", { title: next.step.title })}
          </a>
        ) : (
          <p className="mr-finished">{t("home.finished")}</p>
        )}
      </header>
      {wide && (
        <div className="mr-map">
          <TransitMap stations={stations} tracks={tracks} label={t("road.map")} still />
        </div>
      )}
      <div className="mr-split">
        <div>
          {roadmap.stages.map((stage, i) => (
            <section
              key={stage.id}
              className="mr-stage"
              style={{ "--line": lineColour(i) } as CSSProperties}
            >
              <h2>{stage.title}</h2>
              <ol>
                {stage.stepIds.map((id) => {
                  const s = byId.get(id)!;
                  return (
                    <li key={id} data-state={s.state}>
                      <StationMark state={s.state} stage={i} />
                      <a href={s.href}>
                        <strong>{s.title}</strong>
                        <span>
                          {s.state === "done"
                            ? s.stateLabel
                            : t("step.minutes", { count: steps[id]!.minutes })}
                        </span>
                      </a>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
        <aside>
          <h2>{t("road.outcomes")}</h2>
          <ul>
            {roadmap.outcomes.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
          <Button onClick={() => void saveFile(content)}>{t("road.save")}</Button>
        </aside>
      </div>
    </main>
  );
};
