import {
  acceptAddition,
  askForSteps,
  dropAddition,
  giveMaterials,
  withoutProposed,
  type Project,
} from "@mindroads/engine";
import { Button, Notice } from "@mindroads/ui";
import { useState } from "react";
import { useT } from "../i18n.tsx";
import { AskForm, useAsk } from "./Ask.tsx";
import { NeedsModel } from "./ChangeAll.tsx";
import { edit, editNow, run, useMaker } from "./maker.ts";
import { SeeQueue } from "./SeeQueue.tsx";
import { Working } from "./Working.tsx";

/** For what a roadmap does not teach yet. The steps that are there stay as they are. */
export const AddSteps = ({ project }: { project: Project }) => {
  const { t } = useT();
  const { running, job } = useMaker();
  const { id, addition, paused } = project;
  const [open, setOpen] = useState(addition !== null);
  const ask = useAsk(addition?.wish ?? "");
  const steps = addition?.stage?.steps;
  const planning =
    running === id && (job?.kind === "extend" || job?.kind === "digest") ? job : null;
  /** The answer to a question that was taken back must not come after all. */
  const leave = () => void (planning ? editNow : edit)(id, dropAddition);
  return (
    <details
      className="mr-tools mr-all"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>{t("add.title")}</summary>
      {(!addition || addition.failed) && (
        <>
          <NeedsModel />
          <p>{t("add.intro")}</p>
          <AskForm
            ask={ask}
            keeps
            label={t("add.what")}
            placeholder={t("add.example")}
            submit={t("add.go")}
            onSend={(words, given) =>
              void edit(id, (p) => askForSteps(giveMaterials(p, given), words)).then(() => run(id))
            }
          />
        </>
      )}
      <div role="status">
        {addition?.failed && <Notice tone="warning">{t("add.failed")}</Notice>}
        {addition && !steps && !addition.failed && (
          <>
            <p>
              <strong>{addition.wish}</strong>
            </p>
            <p>
              {t(
                planning
                  ? planning.kind === "digest"
                    ? "make.digest"
                    : "add.working"
                  : paused
                    ? "make.paused"
                    : "change.waits",
              )}{" "}
              {!planning && <SeeQueue />}
            </p>
          </>
        )}
        {steps && <p>{t("add.ready")}</p>}
      </div>
      {planning && <Working job={planning} />}
      {steps && (
        <>
          <h3>{addition.stage!.title}</h3>
          <ol className="mr-list">
            {steps.map((s) => (
              <li key={s.id}>
                <strong>{s.title}</strong>{" "}
                <button
                  type="button"
                  className="mr-link"
                  aria-label={t("links.removeOne", { title: s.title })}
                  onClick={() => void edit(id, (p) => withoutProposed(p, s.id))}
                >
                  {t("links.remove")}
                </button>
                <br />
                {s.goal}. {t("step.minutes", { count: s.minutes })}
              </li>
            ))}
          </ol>
        </>
      )}
      {addition && !addition.failed && (
        <div className="mr-sheet-actions">
          {steps && (
            <Button
              kind="primary"
              onClick={() => {
                setOpen(false);
                ask.clear();
                void edit(id, acceptAddition).then(() => run(id));
              }}
            >
              {t("add.accept", { count: steps.length })}
            </Button>
          )}
          <Button onClick={leave}>{t(steps ? "add.other" : "change.cancel")}</Button>
        </div>
      )}
    </details>
  );
};
