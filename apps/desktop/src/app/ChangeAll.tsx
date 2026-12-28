import {
  dropRule,
  isReady,
  plannedSteps,
  rewriteFailed,
  rewritesOf,
  stopRewriting,
  wishForAll,
  type Project,
} from "@mindroads/engine";
import { Button, Notice } from "@mindroads/ui";
import { useState } from "react";
import { useT } from "../i18n.tsx";
import { edit, editNow, minutesFor, run, useMaker } from "./maker.ts";

export const IDEAS = ["shorter", "simpler", "deeper", "examples", "practice"] as const;

/** One wish for every step, whether it is written already or not. */
export const ChangeAll = ({ project }: { project: Project }) => {
  const { t } = useT();
  const maker = useMaker();
  const [text, setText] = useState("");
  const { id, rules } = project;
  const written = plannedSteps(project).filter((s) => project.written[s.id]).length;
  const open = plannedSteps(project).some((s) => !isReady(project, s.id));
  const minutes = minutesFor(maker, written);
  const { waiting, failed } = rewritesOf(project);
  /** A lesson that is being written now would not know about the change, so it begins again. */
  const act = (change: (p: Project) => Project) => {
    const kind = maker.running === id ? maker.job?.kind : undefined;
    return (kind === "write" || kind === "improve" ? editNow : edit)(id, change);
  };
  return (
    <>
      <p>
        {t(written === 0 ? "all.introPlan" : open ? "all.introSome" : "all.intro", {
          count: written,
        })}{" "}
        {written > 0 && minutes !== null && t("all.time", { minutes })}
      </p>
      <div className="mr-chips">
        {IDEAS.map((idea) => (
          // Only fills the line: this is too much work to begin with one press.
          <Button key={idea} onClick={() => setText(t(`change.${idea}`))}>
            {t(`change.${idea}`)}
          </Button>
        ))}
      </div>
      <form
        className="mr-line"
        onSubmit={(e) => {
          e.preventDefault();
          const wish = text;
          setText("");
          // A plan that waits for its yes, or a pause, stays as it is when nothing is to rewrite.
          void act((p) => wishForAll(p, wish)).then(() => (written > 0 ? run(id) : undefined));
        }}
      >
        <label className="mr-field">
          {t("all.own")}
          <input
            type="text"
            required
            maxLength={500}
            value={text}
            placeholder={t("all.ownExample")}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <Button type="submit" kind="primary" disabled={!text.trim()}>
          {written === 0 ? t("all.goPlan") : t("all.go", { count: written })}
        </Button>
      </form>
      <div role="status">
        {waiting.length > 0 && (
          <div className="mr-allstate">
            <p>{t("short.working", { count: waiting.length })}</p>
            <Button onClick={() => void act(stopRewriting)}>{t("all.stop")}</Button>
          </div>
        )}
      </div>
      {failed.length > 0 && (
        <Notice tone="warning">
          <p>{t("all.failed", { count: failed.length })}</p>
          <Button onClick={() => void edit(id, rewriteFailed).then(() => run(id))}>
            {t("make.again")}
          </Button>
        </Notice>
      )}
      {rules.length > 0 && (
        <>
          <h3>{t("all.rules")}</h3>
          <ul className="mr-list">
            {rules.map((rule) => (
              <li key={rule}>
                {rule}{" "}
                <button
                  type="button"
                  className="mr-link"
                  aria-label={t("links.removeOne", { title: rule })}
                  onClick={() => void edit(id, (p) => dropRule(p, rule))}
                >
                  {t("links.remove")}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
};

/** On the plan and on the map. Closed, so that the map stays in sight. */
export const ChangeAllSection = ({ project }: { project: Project }) => {
  const { t } = useT();
  return (
    <details className="mr-tools mr-all">
      <summary>{t("all.title")}</summary>
      <ChangeAll project={project} />
    </details>
  );
};
