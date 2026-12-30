import { handOver, stageOf, type Project } from "@mindroads/engine";
import { Button, Notice } from "@mindroads/ui";
import { useState } from "react";
import { useT } from "../i18n.tsx";
import { turnOn, useAssistant } from "./assistant.ts";
import { Copy } from "./AssistantPage.tsx";
import { edit, run } from "./maker.ts";
import { useModels } from "./models.ts";

/** What happens to a roadmap that the learner's own assistant makes, and what to do next. */
export const WithAssistant = ({ project }: { project: Project }) => {
  const { t, locale } = useT();
  const { on, heard } = useAssistant();
  const { installed } = useModels();
  const [sure, setSure] = useState(false);
  const stage = stageOf(project);
  const [last] = heard;
  if (stage !== "plan" && stage !== "write" && stage !== "approval") return null;
  return (
    <div className="mr-form">
      {!on && (
        <Notice tone="warning">
          <p>{t("build.off")}</p>
          <Button onClick={() => void turnOn(true)}>{t("build.on")}</Button>
        </Notice>
      )}
      {stage === "approval" ? (
        <p>{t("build.approve")}</p>
      ) : (
        <>
          <p role="status">
            <strong>{t(`build.${stage}`)}</strong> {t("build.say")}
          </p>
          <Copy text={t(`build.sentence.${stage}`)} />
          <p className="mr-note">
            {last
              ? t("assistant.last", {
                  time: new Intl.DateTimeFormat(locale, { timeStyle: "medium" }).format(last.at),
                })
              : t("assistant.nobody")}{" "}
            <a href="#/assistant">{t(last ? "assistant.heard" : "check.connect")}</a>
          </p>
        </>
      )}
      {installed.length > 0 &&
        (sure ? (
          <div className="mr-sure" role="group" aria-label={t("build.handOver")}>
            <p>{t("build.handOverSure")}</p>
            <Button
              kind="primary"
              onClick={() => void edit(project.id, handOver).then(() => run(project.id))}
            >
              {t("build.handOverYes")}
            </Button>
            <Button autoFocus onClick={() => setSure(false)}>
              {t("build.handOverNo")}
            </Button>
          </div>
        ) : (
          <div>
            <Button onClick={() => setSure(true)}>{t("build.handOver")}</Button>
          </div>
        ))}
    </div>
  );
};
