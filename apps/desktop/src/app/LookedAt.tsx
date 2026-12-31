import { isStillLooked, waitingFixes, type Project } from "@mindroads/engine";
import type { Step } from "@mindroads/format";
import { useT } from "../i18n.tsx";
import { useAssistant } from "./assistant.ts";

/** Which assistant read this lesson. It is gone once the lesson changes in another way. */
export const LookedAt = ({ project, step }: { project: Project; step: Step }) => {
  const { t, locale } = useT();
  const check = useAssistant().checks[project.id];
  const looked = isStillLooked(check, step);
  const waiting = waitingFixes(check, project, step.id).length;
  if (!looked && !waiting) return null;
  return (
    <p className="mr-note">
      {looked &&
        t("check.by", {
          name: looked.by,
          date: new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(
            new Date(looked.at),
          ),
        })}{" "}
      {waiting > 0 && (
        <a href={`#/road/${project.id}/check`}>{t("check.see", { count: waiting })}</a>
      )}
    </p>
  );
};
