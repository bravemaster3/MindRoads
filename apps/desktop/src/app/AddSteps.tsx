import {
  acceptAddition,
  askForSteps,
  dropAddition,
  withoutProposed,
  type Project,
} from "@mindroads/engine";
import { Button, Notice } from "@mindroads/ui";
import { useState } from "react";
import { useT } from "../i18n.tsx";
import { edit, editNow, run, useMaker } from "./maker.ts";
import { Working } from "./Working.tsx";

/** For what a roadmap does not teach yet. The steps that are there stay as they are. */
export const AddSteps = ({ project }: { project: Project }) => {
  const { t } = useT();
  const { running, job } = useMaker();
  const { id, addition, paused } = project;
  const [open, setOpen] = useState(addition !== null);
  const [text, setText] = useState(addition?.wish ?? "");
  const steps = addition?.stage?.steps;
  const planning = running === id && job?.kind === "extend" ? job : null;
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
          <p>{t("add.intro")}</p>
          <form
            className="mr-line"
            onSubmit={(e) => {
              e.preventDefault();
              void edit(id, (p) => askForSteps(p, text)).then(() => run(id));
            }}
          >
            <label className="mr-field">
              {t("add.what")}
              <input
                type="text"
                required
                maxLength={500}
                value={text}
                placeholder={t("add.example")}
                onChange={(e) => setText(e.target.value)}
              />
            </label>
            <Button type="submit" kind="primary" disabled={!text.trim()}>
              {t("add.go")}
            </Button>
          </form>
        </>
      )}
      <div role="status">
        {addition?.failed && <Notice tone="warning">{t("add.failed")}</Notice>}
        {addition && !steps && !addition.failed && (
          <>
            <p>
              <strong>{addition.wish}</strong>
            </p>
            <p>{t(planning ? "add.working" : paused ? "make.paused" : "change.waits")}</p>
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
                setText("");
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
