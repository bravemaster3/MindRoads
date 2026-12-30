import { isRevisionReady, waitingFixes, type Project } from "@mindroads/engine";
import { useId, useState } from "react";
import { useT } from "../i18n.tsx";
import { AddSteps } from "./AddSteps.tsx";
import { useAssistant } from "./assistant.ts";
import { ChangeAll } from "./ChangeAll.tsx";
import { CheckTool } from "./CheckTool.tsx";
import { PlanAgain } from "./PlanAgain.tsx";

type Tool = "all" | "add" | "replan" | "check";

/**
 * What can be done with a whole roadmap, side by side in one row. One opens below the row at a
 * time, and all are closed at first, so that the map stays in sight.
 */
export const RoadmapTools = ({ project }: { project: Project }) => {
  const { t } = useT();
  const id = useId();
  const { addition, revision, approved } = project;
  const found = waitingFixes(useAssistant().checks[project.id], project).length;
  const [open, setOpen] = useState<Tool | null>(revision ? "replan" : addition ? "add" : null);
  const close = () => setOpen(null);
  const tools = [
    { tool: "all", waits: false, panel: <ChangeAll project={project} /> },
    ...(approved
      ? ([
          {
            tool: "add",
            waits: Boolean(addition?.stage?.steps),
            panel: <AddSteps project={project} onDone={close} />,
          },
          {
            tool: "replan",
            waits: isRevisionReady(project),
            panel: <PlanAgain project={project} onDone={close} />,
          },
          {
            tool: "check",
            waits: found > 0,
            panel: <CheckTool project={project} />,
          },
        ] as const)
      : []),
  ] as const;
  return (
    <section className="mr-roadtools" aria-label={t("tools.title")}>
      <div className="mr-toolrow">
        {tools.map(({ tool, waits }) => (
          <button
            key={tool}
            type="button"
            aria-expanded={open === tool}
            aria-controls={`${id}${tool}`}
            onClick={() => setOpen(open === tool ? null : tool)}
          >
            <span>{t(`${tool}.title`)}</span>
            {waits && <span className="mr-waits" role="img" aria-label={t("tools.waits")} />}
          </button>
        ))}
      </div>
      {/* The closed ones stay on the page, so that words that were typed there are not lost. */}
      {tools.map(({ tool, panel }) => (
        <div
          key={tool}
          id={`${id}${tool}`}
          className="mr-tools mr-all"
          data-tool={tool}
          hidden={open !== tool}
        >
          {panel}
        </div>
      ))}
    </section>
  );
};
