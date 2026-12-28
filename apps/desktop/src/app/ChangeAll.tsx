import {
  changeRule,
  checkExamples,
  LONGEST_WISH,
  dropRule,
  examplesOf,
  giveMaterials,
  isReady,
  plannedSteps,
  rewriteFailed,
  rewritesOf,
  stopChecking,
  stopRewriting,
  wishForAll,
  type Project,
} from "@mindroads/engine";
import { Button, Notice } from "@mindroads/ui";
import { useState } from "react";
import { useT } from "../i18n.tsx";
import { AskForm, GivenList, useAsk } from "./Ask.tsx";
import { edit, editNow, minutesFor, run, useMaker } from "./maker.ts";
import { useModels } from "./models.ts";

/** Nothing can be written without one. */
export const NeedsModel = () => {
  const { t } = useT();
  const { computer, installed } = useModels();
  if (!computer || installed.length > 0) return null;
  return (
    <Notice tone="warning">
      {t("change.noModel")} <a href="#/models">{t("models.title")}</a>
    </Notice>
  );
};

export const IDEAS = ["shorter", "simpler", "deeper", "examples", "practice"] as const;

/** Lessons from before were not solved a second time. New ones are, before anybody sees them. */
const CheckExamples = ({ project }: { project: Project }) => {
  const { t } = useT();
  const { id } = project;
  const { unchecked, waiting, right, mended, removed } = examplesOf(project);
  const done = right + mended + removed;
  const { installed } = useModels();
  if (unchecked.length + done === 0) return null;
  return (
    <section>
      <h3>{t("example.title")}</h3>
      <div role="status">
        {done > 0 && <p>{t("example.done", { right, mended, removed })}</p>}
        {waiting.length > 0 && (
          <div className="mr-allstate">
            <p>{t("example.waiting", { count: waiting.length })}</p>
            <Button onClick={() => void editNow(id, stopChecking)}>{t("change.cancel")}</Button>
          </div>
        )}
      </div>
      {waiting.length === 0 && unchecked.length > 0 && installed.length > 0 && (
        <>
          <p>{t("example.intro")}</p>
          <Button onClick={() => void edit(id, checkExamples).then(() => run(id))}>
            {t("example.go", { count: unchecked.length })}
          </Button>
        </>
      )}
    </section>
  );
};

const Rule = ({ project, rule }: { project: Project; rule: string }) => {
  const { t } = useT();
  const [text, setText] = useState<string | null>(null);
  if (text === null)
    return (
      <li>
        <span>{rule}</span>
        <button
          type="button"
          className="mr-link"
          aria-label={t("all.ruleChangeOne", { rule })}
          onClick={() => setText(rule)}
        >
          {t("change.open")}
        </button>
        <button
          type="button"
          className="mr-link"
          aria-label={t("links.removeOne", { title: rule })}
          onClick={() => void edit(project.id, (p) => dropRule(p, rule))}
        >
          {t("links.remove")}
        </button>
      </li>
    );
  return (
    <li>
      <form
        className="mr-askform"
        onSubmit={(e) => {
          e.preventDefault();
          setText(null);
          void edit(project.id, (p) => changeRule(p, rule, text));
        }}
      >
        <label className="mr-field">
          {t("all.ruleWords")}
          <textarea
            autoFocus
            rows={2}
            maxLength={LONGEST_WISH}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <div className="mr-sheet-actions">
          <Button type="submit" disabled={!text.trim()}>
            {t("all.ruleSave")}
          </Button>
          <Button onClick={() => setText(null)}>{t("change.cancel")}</Button>
        </div>
      </form>
    </li>
  );
};
/** What every lesson has to follow, from the first words of the learner or said later. */
export const Rules = ({ project }: { project: Project }) => {
  const { t } = useT();
  const { rules, approved } = project;
  if (rules.length === 0) return null;
  const title = `rules-${project.id}`;
  return (
    <section className="mr-rules" aria-labelledby={title}>
      <h3 id={title}>{t(approved ? "all.rules" : "all.rulesPlan")}</h3>
      {!approved && <p className="mr-note">{t("all.rulesHow")}</p>}
      <ul className="mr-list">
        {rules.map((rule) => (
          <Rule key={rule} project={project} rule={rule} />
        ))}
      </ul>
    </section>
  );
};

/** One wish for every step, whether it is written already or not. */
export const ChangeAll = ({ project }: { project: Project }) => {
  const { t } = useT();
  const maker = useMaker();
  const ask = useAsk();
  const { id } = project;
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
      <NeedsModel />
      <p>
        {t(written === 0 ? "all.introPlan" : open ? "all.introSome" : "all.intro", {
          count: written,
        })}{" "}
        {written > 0 && minutes !== null && t("all.time", { minutes })}
      </p>
      <div className="mr-chips">
        {IDEAS.map((idea) => (
          // Only fills the line: this is too much work to begin with one press.
          <Button key={idea} onClick={() => ask.setText(t(`change.${idea}`))}>
            {t(`change.${idea}`)}
          </Button>
        ))}
      </div>
      <AskForm
        ask={ask}
        label={t("all.own")}
        placeholder={t("all.ownExample")}
        submit={written === 0 ? t("all.goPlan") : t("all.go", { count: written })}
        onSend={(words, given) =>
          // A plan that waits for its yes, or a pause, stays as it is when nothing is to rewrite.
          void act((p) => wishForAll(giveMaterials(p, given), words)).then(() =>
            written > 0 ? run(id) : undefined,
          )
        }
      />
      {project.approved && (
        <p className="mr-note">
          {t("all.sameSteps")} <a href={`#/road/${id}`}>{t("all.toMap")}</a>
        </p>
      )}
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
      {/* On a plan they stand open above this. */}
      {project.approved && <Rules project={project} />}
      <CheckExamples project={project} />
      <GivenList project={project} />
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
