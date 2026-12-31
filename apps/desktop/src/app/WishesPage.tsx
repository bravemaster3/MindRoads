import { LONGEST_WISH, plannedSteps, wishFor, type Project } from "@mindroads/engine";
import type { Content } from "@mindroads/format";
import type { HubWish } from "@mindroads/host";
import { Button, Info, Notice } from "@mindroads/ui";
import { useEffect, useId, useState } from "react";
import { useT } from "../i18n.tsx";
import { askToCheck } from "./assistant.ts";
import { NeedsModel } from "./ChangeAll.tsx";
import { edit, run, useProjectOf } from "./maker.ts";
import { Say } from "./Say.tsx";
import { againWish, closeWishes, lookForWishes, startWish, useWishes } from "./wishes.ts";

const wishesHref = (roadmap: string) => `#/road/${roadmap}/comments`;

/** On the page of a roadmap. Not there while nobody wrote. */
export const WishesCard = ({ roadmap }: { roadmap: string }) => {
  const { t } = useT();
  const count = useWishes().list.filter((w) => w.roadmap === roadmap).length;
  if (count === 0) return null;
  return (
    <section className="mr-card-plain">
      <h2>{t("wish.title")}</h2>
      <p>{t("wish.have", { count })}</p>
      <a className="mr-button" data-kind="primary" href={wishesHref(roadmap)}>
        {t("wish.open")}
      </a>
    </section>
  );
};

/** All comments on one lesson become one wish, because the lesson is written once. */
const Lesson = ({
  project,
  step,
  number,
  wishes,
}: {
  project: Project;
  step: { id: string; title: string };
  number: number;
  wishes: HubWish[];
}) => {
  const { t, locale } = useT();
  const id = useId();
  const started = useWishes().started[step.id];
  const [text, setText] = useState(started?.text ?? wishes.map((w) => w.body).join("\n\n"));
  const [asked, setAsked] = useState(false);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const ids = wishes.map((w) => w.id);
  const words = text.trim().slice(0, LONGEST_WISH);
  const href = `#/road/${project.id}/${step.id}`;
  return (
    <section className="mr-card-plain mr-wishes">
      <h2>
        <a href={href}>
          {number}. {step.title}
        </a>
      </h2>
      <ul>
        {wishes.map((w) => {
          const name = w.author ?? t("wish.nobody");
          return (
            <li key={w.id}>
              <p className="mr-note">
                {t("wish.from", { name, date: date.format(new Date(w.date)) })}
              </p>
              <blockquote>{w.body}</blockquote>
              <button
                type="button"
                className="mr-link"
                aria-label={t("wish.leaveOne", { name })}
                onClick={() => void closeWishes(step.id, [w.id], "declined")}
              >
                {t("wish.leave")}
              </button>
            </li>
          );
        })}
      </ul>
      {started ? (
        <>
          <p role="status">
            <strong>{started.text}</strong>
          </p>
          {asked ? (
            <>
              <p>
                {t("wish.checks")} <a href={`#/road/${project.id}/check`}>{t("wish.see")}</a>
              </p>
              <Say text={t("check.sentence")} />
            </>
          ) : (
            <p>{t("wish.started")}</p>
          )}
          <div className="mr-sheet-actions">
            <a className="mr-button" data-kind="primary" href={href}>
              {t("wish.toLesson")}
            </a>
            {/* Only what was there when the model began. A later comment waits for its turn. */}
            <Button
              onClick={() =>
                void closeWishes(
                  step.id,
                  ids.filter((x) => started.ids.includes(x)),
                  "done",
                )
              }
            >
              {t("wish.done")}
            </Button>
            <Button kind="quiet" onClick={() => againWish(step.id)}>
              {t("wish.again")}
            </Button>
          </div>
        </>
      ) : (
        <>
          <label className="mr-field" htmlFor={id}>
            {t("wish.what")}
            <textarea
              id={id}
              rows={4}
              maxLength={LONGEST_WISH}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          <NeedsModel />
          <div className="mr-sheet-actions">
            <Button
              kind="primary"
              disabled={!words}
              onClick={() => {
                startWish(step.id, ids, words);
                setAsked(false);
                void edit(project.id, (p) => wishFor(p, step.id, words)).then(() =>
                  run(project.id),
                );
              }}
            >
              {t("wish.go")}
            </Button>
            <Button
              disabled={!words}
              onClick={() => {
                startWish(step.id, ids, words);
                setAsked(true);
                void askToCheck(project, [step.id], { [step.id]: words });
              }}
            >
              {t("wish.assistant")}
            </Button>
          </div>
        </>
      )}
    </section>
  );
};

/** What readers would change, lesson by lesson. The keeper edits it, and a model carries it out. */
export const WishesPage = ({
  project: made,
  content,
}: {
  project: Project | undefined;
  content: Content | undefined;
}) => {
  const { t } = useT();
  const project = useProjectOf(content, made);
  const { list, problem } = useWishes();
  useEffect(() => void lookForWishes(), []);
  if (!project) return null;
  const mine = list.filter((w) => w.roadmap === project.id);
  const steps = plannedSteps(project);
  const lost = mine.filter((w) => !steps.some((s) => s.id === w.step));
  return (
    <main className="mr-page">
      <a className="mr-back" href={`#/road/${project.id}`}>
        {t("step.toMap")}
      </a>
      <div className="mr-headed">
        <h1 className="mr-display">{t("wish.title")}</h1>
        <Info label={t("info.open")}>{t("wish.how")}</Info>
      </div>
      {problem && (
        <Notice tone="error">
          <p>{t("wish.problem", { reason: problem })}</p>
        </Notice>
      )}
      {mine.length === 0 && !problem && <p role="status">{t("wish.none")}</p>}
      {steps.map((step, i) => {
        const wishes = mine.filter((w) => w.step === step.id);
        return (
          wishes.length > 0 && (
            <Lesson key={step.id} project={project} step={step} number={i + 1} wishes={wishes} />
          )
        );
      })}
      {lost.map((w) => (
        <section key={w.id} className="mr-card-plain mr-wishes">
          <p className="mr-note">{t("wish.gone")}</p>
          <blockquote>{w.body}</blockquote>
          <Button onClick={() => void closeWishes(w.step, [w.id], "declined")}>
            {t("wish.leave")}
          </Button>
        </section>
      ))}
    </main>
  );
};
