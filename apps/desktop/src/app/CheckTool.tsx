import { isReady, lessonsLeft, waitingFixes, plannedSteps, type Project } from "@mindroads/engine";
import { Button, Info, Notice } from "@mindroads/ui";
import { useId, useState } from "react";
import { useT } from "../i18n.tsx";
import { askToCheck, stopCheck, useAssistant } from "./assistant.ts";
import { Copy } from "./AssistantPage.tsx";
import { numbersIn } from "./numbers.ts";

/** Asks the learner's own assistant to read lessons. What it finds waits for a yes. */
export const CheckTool = ({ project }: { project: Project }) => {
  const { t } = useT();
  const id = useId();
  const { checks, heard } = useAssistant();
  const [which, setWhich] = useState("");
  const [wrong, setWrong] = useState(false);
  const check = checks[project.id];
  const steps = plannedSteps(project);
  const found = waitingFixes(check, project).length;
  const left = check ? lessonsLeft(check).length : 0;
  const start = () => {
    const numbers = numbersIn(which, steps.length);
    const lessons = steps.filter(
      (s, i) => isReady(project, s.id) && (!numbers || numbers.includes(i + 1)),
    );
    setWrong(lessons.length === 0);
    if (lessons.length)
      void askToCheck(
        project,
        lessons.map((s) => s.id),
      );
  };
  return (
    <>
      {check?.open ? (
        <div role="status">
          <p>{t("check.waits", { left, total: check.lessons.length })}</p>
          <p>{t("check.say")}</p>
          <Copy text={t("check.sentence")} />
          {heard.length === 0 && (
            <p>
              {t("check.notYet")} <a href="#/assistant">{t("check.connect")}</a>
            </p>
          )}
          <Button onClick={() => void stopCheck(project.id)}>{t("check.stop")}</Button>
        </div>
      ) : (
        <form
          className="mr-form"
          onSubmit={(e) => {
            e.preventDefault();
            start();
          }}
        >
          <div className="mr-headed">
            <p>{t("check.what")}</p>
            <Info label={t("info.open")}>{t("check.sees")}</Info>
          </div>
          <label className="mr-field" htmlFor={id}>
            {t("check.which")}
            <input
              id={id}
              type="text"
              value={which}
              placeholder={t("check.whichExample")}
              onChange={(e) => setWhich(e.target.value)}
            />
          </label>
          {wrong && <Notice tone="error">{t("check.noLesson")}</Notice>}
          <div className="mr-sheet-actions">
            <Button type="submit" kind="primary">
              {t("check.go")}
            </Button>
            <a className="mr-plain" href="#/assistant">
              {t("check.connect")}
            </a>
          </div>
        </form>
      )}
      {(found > 0 || Object.keys(check?.looked ?? {}).length > 0) && (
        <p>
          <a className={found ? "mr-go" : "mr-plain"} href={`#/road/${project.id}/check`}>
            {t("check.see", { count: found })}
          </a>
        </p>
      )}
    </>
  );
};
