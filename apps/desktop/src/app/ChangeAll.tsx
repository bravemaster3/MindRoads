import {
  changeRule,
  checkExamples,
  correct,
  correctionsIn,
  dropCorrection,
  LONGEST_WISH,
  dropRule,
  examplesOf,
  isFollowed,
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
import { Button, Info, Notice } from "@mindroads/ui";
import { useState } from "react";
import { useT } from "../i18n.tsx";
import { AskForm, GivenList, textOf, useAsk } from "./Ask.tsx";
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
      <div className="mr-headed">
        <h3>{t("example.title")}</h3>
        <Info label={t("info.open")}>{t("example.intro")}</Info>
      </div>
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
      <div className="mr-headed">
        <h3 id={title}>{t(approved ? "all.rules" : "all.rulesPlan")}</h3>
        {!approved && <Info label={t("info.open")}>{t("all.rulesHow")}</Info>}
      </div>
      <ul className="mr-list">
        {rules.map((rule) => (
          <Rule key={rule} project={project} rule={rule} />
        ))}
      </ul>
    </section>
  );
};

/** What somebody who knows the subject corrected. It counts for every later version too. */
const Corrected = ({ project }: { project: Project }) => {
  const { t } = useT();
  const all = plannedSteps(project).flatMap((s, i) => {
    const known = project.corrections?.[s.id];
    return known?.length ? [{ ...s, number: i + 1, known }] : [];
  });
  if (all.length === 0) return null;
  const doubts = all.filter((x) => !project.wishes[x.id] && x.known.some((k) => k.doubt)).length;
  return (
    <section>
      <div className="mr-headed">
        <h3>{t("correct.title")}</h3>
        <Info label={t("info.open")}>{t("correct.keeps")}</Info>
      </div>
      {doubts > 0 && <Notice tone="warning">{t("correct.doubts", { count: doubts })}</Notice>}
      <details>
        <summary>{t("correct.count", { count: all.length })}</summary>
        <ul className="mr-list">
          {all.map((x) => (
            <li key={x.id}>
              <span>
                <strong>
                  {x.number}. {x.title}
                </strong>
                {x.known.map((k) => (
                  <span key={k.text} className="mr-correction">
                    {k.text}
                    {k.doubt && !project.wishes[x.id] && (
                      <small>{t("correct.doubt", { why: k.doubt })}</small>
                    )}
                  </span>
                ))}
              </span>
              <button
                type="button"
                className="mr-link"
                aria-label={t("links.removeOne", { title: x.title })}
                onClick={() => void edit(project.id, (p) => dropCorrection(p, x.id))}
              >
                {t("links.remove")}
              </button>
            </li>
          ))}
        </ul>
      </details>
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
  const given = [
    ask.text,
    ...ask.pasted.map((m) => m.text),
    ...ask.files.flatMap((f) => textOf(f)),
  ];
  const list = correctionsIn(given.join("\n\n"), project);
  const titles = plannedSteps(project);
  const mending = list.filter((x) => project.written[x.step] && !isFollowed(project, x)).length;
  /** A lesson that is being written now would not know about the change, so it begins again. */
  const act = (change: (p: Project) => Project) => {
    const kind = maker.running === id ? maker.job?.kind : undefined;
    return (kind === "write" || kind === "improve" ? editNow : edit)(id, change);
  };
  return (
    <>
      <NeedsModel />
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
        about={
          <>
            {t(written === 0 ? "all.introPlan" : open ? "all.introSome" : "all.intro", {
              count: written,
            })}
            {project.approved && (
              <>
                {" "}
                {t("all.sameSteps")} <a href={`#/road/${id}`}>{t("all.toMap")}</a>
              </>
            )}
          </>
        }
        placeholder={t("all.ownExample")}
        submit={
          list.length > 0
            ? t("correct.go", { count: list.length })
            : written === 0
              ? t("all.goPlan")
              : t("all.go", { count: written })
        }
        onSend={(words, given) =>
          // A plan that waits for its yes, or a pause, stays as it is when nothing is to rewrite.
          void act((p) =>
            list.length > 0 ? correct(p, list) : wishForAll(giveMaterials(p, given), words),
          ).then(() => (written > 0 ? run(id) : undefined))
        }
      >
        {written > 0 && list.length === 0 && minutes !== null && (
          <small>{t("all.time", { minutes })}</small>
        )}
      </AskForm>
      {list.length > 0 && (
        <div className="mr-corrections" role="status">
          <p>{t("correct.found", { count: list.length, written: mending })}</p>
          <ul className="mr-list">
            {list.map((x) => {
              const at = titles.findIndex((s) => s.id === x.step);
              return (
                <li key={x.step}>
                  <span>
                    <strong>
                      {at + 1}. {titles[at]!.title}
                    </strong>
                    <span className="mr-correction">{x.text}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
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
      <Corrected project={project} />
      <CheckExamples project={project} />
      <GivenList project={project} />
    </>
  );
};
