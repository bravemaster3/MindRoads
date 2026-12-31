import { codeOf, questionsLeft, type Project } from "@mindroads/engine";
import { Button, Info, Notice } from "@mindroads/ui";
import { useMemo } from "react";
import { useT } from "../i18n.tsx";
import { askToSort, useAssistant } from "./assistant.ts";
import { resume, sortHere, stopSorting, useMaker } from "./maker.ts";
import { useModels } from "./models.ts";
import type { Question } from "./papers.ts";
import { languageOf } from "./Reading.tsx";
import { Say } from "./Say.tsx";
import { useSortings } from "./sortings.ts";

/** Lets the model of this computer, or the learner's own assistant, find out which lesson each question belongs to. */
export const SortTool = ({
  project,
  questions,
}: {
  project: Project;
  questions: readonly Question[];
}) => {
  const { t } = useT();
  const { heard } = useAssistant();
  const sortings = useSortings();
  const { running, aside, problem } = useMaker();
  const here = useModels().installed.length > 0;
  const mine = running === project.id && aside?.kind === "sort";
  const sorting = sortings[project.id];
  const { left, total, doubts } = useMemo(() => {
    const all = new Map(questions.map((q) => [codeOf(q), q]));
    return {
      left: questionsLeft(sorting, project, questions).size,
      total: all.size,
      doubts: [...all].flatMap(([code, q]) => {
        const doubt = sorting?.homes[code]?.doubt;
        return doubt ? [{ code, q, doubt }] : [];
      }),
    };
  }, [sorting, project, questions]);
  const language = languageOf(project.request.language);
  return (
    <section className="mr-card-plain">
      <div className="mr-headed">
        <h2>{t("sort.title")}</h2>
        <Info label={t("info.open")}>{t("sort.sees")}</Info>
      </div>
      <p role="status">
        {left === 0
          ? t("sort.done", { total })
          : left < total
            ? t("sort.some", { done: total - left, total })
            : t("sort.what")}
      </p>
      {left > 0 && !sorting?.open && (
        <>
          <div className="mr-sheet-actions">
            {here ? (
              <Button kind="primary" onClick={() => void sortHere(project)}>
                {t(left < total ? "sort.goOn" : "sort.go")}
              </Button>
            ) : (
              <a className="mr-button" data-kind="primary" href="#/models">
                {t("sort.getModel")}
              </a>
            )}
            <Button onClick={() => void askToSort(project)}>{t("sort.assistant")}</Button>
          </div>
          <p className="mr-note">{t("sort.which")}</p>
        </>
      )}
      {left > 0 && sorting?.open && (
        <>
          {sorting.with === "assistant" ? (
            <>
              <Say text={t("sort.sentence")} />
              {heard.length === 0 && (
                <p>
                  {t("check.notYet")} <a href="#/assistant">{t("check.connect")}</a>
                </p>
              )}
            </>
          ) : problem ? (
            <Notice tone="error">
              <p>{t("make.problem", { reason: problem.reason })}</p>
              <Button onClick={resume}>{t("make.again")}</Button>
            </Notice>
          ) : (
            <p>{t(mine ? "sort.running" : "sort.waits")}</p>
          )}
          <Button onClick={() => void stopSorting(project.id)}>{t("sort.stop")}</Button>
        </>
      )}
      {doubts.length > 0 && (
        <details>
          <summary>{t("sort.doubts", { count: doubts.length })}</summary>
          <ul className="mr-examwrong">
            {doubts.map(({ code, q, doubt }) => (
              <li key={code}>
                <p {...language}>{q.text}</p>
                <p>
                  <strong>
                    {t("exam.right", { answer: q.right.map((x) => q.options[x]).join("; ") })}
                  </strong>
                </p>
                <p>{t("sort.doubt", { by: sorting!.by, why: doubt })}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
};
