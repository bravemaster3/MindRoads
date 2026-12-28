import {
  acceptRevision,
  askForPlan,
  compareRevision,
  dropRevision,
  giveMaterials,
  isRevisionReady,
  keepInRevision,
  originalOf,
  planBefore,
  plannedSteps,
  withoutRevised,
  type Project,
} from "@mindroads/engine";
import { Button, Notice } from "@mindroads/ui";
import { useState } from "react";
import { useT } from "../i18n.tsx";
import { AskForm, GivenList, useAsk } from "./Ask.tsx";
import { NeedsModel } from "./ChangeAll.tsx";
import { edit, editNow, run, useMaker } from "./maker.ts";
import { SeeQueue } from "./SeeQueue.tsx";
import { Working } from "./Working.tsx";

/** Another plan for a roadmap that is written, so that it can follow a curriculum. */
export const PlanAgain = ({ project }: { project: Project }) => {
  const { t } = useT();
  const { running, job } = useMaker();
  const { id, revision, paused } = project;
  const [open, setOpen] = useState(revision !== null);
  const ask = useAsk(revision?.failed ? revision.wish : "");
  const ready = isRevisionReady(project);
  const doing = running === id && (job?.kind === "replan" || job?.kind === "digest") ? job : null;
  const { gone, missing, fate } = compareRevision(project);
  const steps = (revision?.stages ?? []).flatMap((s) => s.steps ?? []);
  const lessons = steps.filter((s) => fate(s) !== "stays").length;
  const leave = () => void (doing ? editNow : edit)(id, dropRevision);
  return (
    <details
      id="plan-again"
      className="mr-tools mr-all"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>{t("replan.title")}</summary>
      {(!revision || revision.failed) && (
        <>
          <NeedsModel />
          {revision?.failed && <Notice tone="warning">{t("replan.failed")}</Notice>}
          <p>{t("replan.intro")}</p>
          <AskForm
            ask={ask}
            keeps
            label={t("replan.what")}
            placeholder={t("replan.example")}
            submit={t("replan.go")}
            onSend={(words, given) =>
              // A lesson that is being written may not be in the new plan.
              void (running === id ? editNow : edit)(id, (p) =>
                askForPlan(giveMaterials(p, given), words),
              ).then(() => run(id))
            }
          >
            {project.earlierPlan && project.approved && (
              <Button onClick={() => void edit(id, planBefore).then(() => run(id))}>
                {t("replan.before")}
              </Button>
            )}
          </AskForm>
          <GivenList project={project} />
        </>
      )}
      <div role="status">
        {revision && !ready && !revision.failed && (
          <>
            <p>
              <strong>{revision.wish}</strong>
            </p>
            <p>
              {doing?.kind === "digest"
                ? t("make.digest")
                : doing
                  ? t("replan.working")
                  : t(paused ? "make.paused" : "change.waits")}{" "}
              {!doing && <SeeQueue />}
            </p>
          </>
        )}
        {ready && <p>{t("replan.ready")}</p>}
      </div>
      {doing && <Working job={doing} />}
      {ready && (
        <>
          {missing.length > 0 && (
            <Notice tone="warning">
              <p>{t("replan.missing", { count: missing.length })}</p>
              <ul>
                {missing.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </Notice>
          )}
          {revision!.stages!.map((stage) => (
            <section key={stage.id}>
              <h3>{stage.title}</h3>
              <ol className="mr-list">
                {stage.steps!.map((s) => (
                  <li key={s.id}>
                    <strong>{s.title}</strong> <small>{t(`replan.${fate(s)}`)}</small>{" "}
                    {steps.length > 1 && (
                      <button
                        type="button"
                        className="mr-link"
                        aria-label={t("links.removeOne", { title: s.title })}
                        onClick={() => void edit(id, (p) => withoutRevised(p, s.id))}
                      >
                        {t("links.remove")}
                      </button>
                    )}
                    <br />
                    {s.goal}.
                    {s.covers && (
                      <details>
                        <summary>{t("replan.covers", { count: s.covers.length })}</summary>
                        <ul>
                          {s.covers.map((x) => (
                            <li key={x}>
                              {x}
                              {originalOf(project, x) && <small>“{originalOf(project, x)}”</small>}
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          ))}
          {gone.length > 0 && (
            <details open>
              <summary>{t("replan.gone", { count: gone.length })}</summary>
              <p>{t("replan.goneNote")}</p>
              <ul className="mr-list">
                {gone.map((s) => (
                  <li key={s.id}>
                    {s.title}{" "}
                    <button
                      type="button"
                      className="mr-link"
                      aria-label={t("replan.keepOne", { title: s.title })}
                      onClick={() => void edit(id, (p) => keepInRevision(p, s.id))}
                    >
                      {t("replan.keepIt")}
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
      {revision && !revision.failed && (
        <div className="mr-sheet-actions">
          {ready && (
            <Button
              kind="primary"
              onClick={() => {
                setOpen(false);
                ask.clear();
                void edit(id, acceptRevision).then(() => run(id));
              }}
            >
              {lessons > 0 ? t("replan.accept", { count: lessons }) : t("replan.acceptAll")}
            </Button>
          )}
          <Button onClick={leave}>
            {t("replan.keep", { count: plannedSteps(project).length })}
          </Button>
        </div>
      )}
    </details>
  );
};
