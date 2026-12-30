import type { Roadmap, Step } from "@mindroads/format";
import { SkillMap, type SkillStage } from "@mindroads/renderers";
import { useMemo } from "react";
import { useNavigate } from "react-router";
import { useT } from "./words.ts";

/** Only what the map shows. The lessons come one at a time. */
export type Outline = Record<string, Pick<Step, "title" | "minutes"> & { topics: Step["topics"] }>;
export const outlineOf = (steps: Record<string, Step>): Outline =>
  Object.fromEntries(
    Object.values(steps).map(({ id, title, minutes, topics = [] }) => [
      id,
      { title, minutes, topics },
    ]),
  );

/** The road with every lesson, as far as this browser came. */
export const RoadMap = ({
  road,
  steps,
  done,
  questions = {},
  to,
}: {
  road: Pick<Roadmap, "stages" | "links" | "language">;
  steps: Outline;
  done: readonly string[];
  questions?: Record<string, number>;
  to: (id: string) => string;
}) => {
  const { t } = useT();
  const navigate = useNavigate();
  const stages = useMemo((): SkillStage[] => {
    const order = road.stages.flatMap((s) => s.stepIds);
    const next = order.find((id) => !done.includes(id));
    return road.stages.map((stage) => ({
      id: stage.id,
      title: stage.title,
      steps: stage.stepIds.map((id) => {
        const step = steps[id]!;
        const state = done.includes(id) ? "done" : id === next ? "next" : "todo";
        return {
          id,
          title: step.title,
          number: order.indexOf(id) + 1,
          note: [
            t("step.minutes", { count: step.minutes }),
            ...(questions[id] ? [t("hub.questions", { count: questions[id] })] : []),
          ].join(" "),
          state,
          stateLabel: t(`lab.map.${state}`),
          topics: step.topics ?? [],
        };
      }),
    }));
  }, [road, steps, done, questions, t]);
  return (
    <div lang={road.language}>
      <SkillMap
        stages={stages}
        links={road.links}
        label={t("road.map")}
        onOpen={(id) => void navigate(to(id))}
      />
    </div>
  );
};
