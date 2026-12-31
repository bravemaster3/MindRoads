import {
  LONGEST_WISH,
  askForSteps,
  plannedSteps,
  wishFor,
  wishForAll,
  type Project,
} from "@mindroads/engine";
import type { Content } from "@mindroads/format";
import type { HubWish } from "@mindroads/host";
import { Button, Info, Notice } from "@mindroads/ui";
import { useEffect, useId, useState } from "react";
import { useT } from "../i18n.tsx";
import { askToCheck } from "./assistant.ts";
import { NeedsModel } from "./ChangeAll.tsx";
import { edit, minutesFor, run, useMaker, useProjectOf } from "./maker.ts";
import { Choices } from "./NewPage.tsx";
import { Say } from "./Say.tsx";
import {
  againWish,
  closeWishes,
  lookForWishes,
  placeOf,
  startWish,
  useWishes,
  type How,
} from "./wishes.ts";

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

const Said = ({ place, wishes, whole }: { place: string; wishes: HubWish[]; whole?: boolean }) => {
  const { t, locale } = useT();
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  return (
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
              aria-label={t(whole ? "wish.leaveWholeOne" : "wish.leaveOne", { name })}
              onClick={() => void closeWishes(place, [w.id], "declined")}
            >
              {t(whole ? "wish.leaveWhole" : "wish.leave")}
            </button>
          </li>
        );
      })}
    </ul>
  );
};

/** A model has it. The readers hear nothing before the keeper says that it is done. */
const Begun = ({
  place,
  wishes,
  roadmap,
  href,
  open,
}: {
  place: string;
  wishes: HubWish[];
  roadmap: string;
  href: string;
  open: string;
}) => {
  const { t } = useT();
  const started = useWishes().started[place];
  if (!started) return null;
  const { text, how, ids } = started;
  return (
    <>
      <p role="status">
        <strong>{text}</strong>
      </p>
      {how === "assistant" ? (
        <>
          <p>
            {t("wish.checks")} <a href={`#/road/${roadmap}/check`}>{t("wish.see")}</a>
          </p>
          <Say text={t("check.sentence")} />
        </>
      ) : (
        <p>{t(how === "one" ? "wish.started" : `wish.started.${how}`)}</p>
      )}
      <div className="mr-sheet-actions">
        <a className="mr-button" data-kind="primary" href={href}>
          {open}
        </a>
        {/* Only what was there when the model began. A later comment waits for its turn. */}
        <Button
          onClick={() =>
            void closeWishes(
              place,
              wishes.map((w) => w.id).filter((x) => ids.includes(x)),
              "done",
            )
          }
        >
          {t("wish.done")}
        </Button>
        <Button kind="quiet" onClick={() => againWish(place)}>
          {t("wish.again")}
        </Button>
      </div>
    </>
  );
};

/** The words of the readers, for the keeper to change before a model gets them. */
const useWords = (place: string, wishes: HubWish[]) => {
  const id = useId();
  const started = useWishes().started[place];
  const [text, setText] = useState(started?.text ?? wishes.map((w) => w.body).join("\n\n"));
  const box = (label: string) => (
    <label className="mr-field" htmlFor={id}>
      {label}
      <textarea
        id={id}
        rows={4}
        maxLength={LONGEST_WISH}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
    </label>
  );
  return { started, box, words: text.trim().slice(0, LONGEST_WISH) };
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
  const { t } = useT();
  const { started, box, words } = useWords(step.id, wishes);
  const href = `#/road/${project.id}/${step.id}`;
  const start = (how: How) =>
    startWish(
      step.id,
      wishes.map((w) => w.id),
      words,
      how,
    );
  return (
    <section className="mr-card-plain mr-wishes">
      <h2>
        <a href={href}>
          {number}. {step.title}
        </a>
      </h2>
      <Said place={step.id} wishes={wishes} />
      {started ? (
        <Begun
          place={step.id}
          wishes={wishes}
          roadmap={project.id}
          href={href}
          open={t("wish.toLesson")}
        />
      ) : (
        <>
          {box(t("wish.what"))}
          <NeedsModel />
          <div className="mr-sheet-actions">
            <Button
              kind="primary"
              disabled={!words}
              onClick={() => {
                start("one");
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
                start("assistant");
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

/** Comments on all of it. Only the keeper knows whether they ask for new lessons or other ones. */
const Whole = ({ project, wishes }: { project: Project; wishes: HubWish[] }) => {
  const { t } = useT();
  const maker = useMaker();
  const place = placeOf(wishes[0]!);
  const { started, box, words } = useWords(place, wishes);
  const [how, setHow] = useState<"some" | "add" | "all">("some");
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const steps = plannedSteps(project);
  const written = steps.filter((s) => project.written[s.id]);
  const minutes = minutesFor(maker, written.length);
  // One proposal at a time: a second one would take the place of the first.
  const taken = how === "add" && project.addition !== null && !project.addition?.failed;
  const ready = Boolean(words) && !taken && (how !== "some" || chosen.length > 0);
  const start = (by: How) =>
    startWish(
      place,
      wishes.map((w) => w.id),
      words,
      by,
    );
  const change = (p: Project) =>
    how === "add"
      ? askForSteps(p, words)
      : how === "all"
        ? wishForAll(p, words)
        : chosen.reduce((now, id) => wishFor(now, id, words), p);
  return (
    <section className="mr-card-plain mr-wishes">
      <h2>{t("wish.whole")}</h2>
      <Said place={place} wishes={wishes} whole />
      {started ? (
        <Begun
          place={place}
          wishes={wishes}
          roadmap={project.id}
          href={`#/road/${project.id}`}
          open={t("wish.toRoad")}
        />
      ) : (
        <>
          {box(t("wish.whatWhole"))}
          <Choices
            name="how"
            title={t("wish.how.title")}
            value={how}
            onChange={setHow}
            options={(["some", "add", "all"] as const).map((value) => ({
              value,
              label: t(`wish.how.${value}`),
              note: t(`wish.how.${value}.note`),
            }))}
          />
          {how === "some" && (
            <fieldset className="mr-wish-lessons">
              <legend>{t("wish.which")}</legend>
              {written.map((s) => (
                <label key={s.id}>
                  <input
                    type="checkbox"
                    checked={chosen.includes(s.id)}
                    onChange={(e) =>
                      setChosen(
                        e.target.checked ? [...chosen, s.id] : chosen.filter((x) => x !== s.id),
                      )
                    }
                  />
                  {steps.indexOf(s) + 1}. {s.title}
                </label>
              ))}
            </fieldset>
          )}
          {how === "all" && minutes !== null && (
            <p className="mr-note">{t("all.time", { minutes })}</p>
          )}
          {taken && <Notice tone="warning">{t("wish.taken")}</Notice>}
          <NeedsModel />
          <div className="mr-sheet-actions">
            <Button
              kind="primary"
              disabled={!ready}
              onClick={() => {
                start(how);
                void edit(project.id, change).then(() => run(project.id));
              }}
            >
              {t(`wish.go.${how}`)}
            </Button>
            {how !== "add" && (
              <Button
                disabled={!ready}
                onClick={() => {
                  const ids = how === "all" ? written.map((s) => s.id) : [...chosen];
                  start("assistant");
                  void askToCheck(project, ids, Object.fromEntries(ids.map((x) => [x, words])));
                }}
              >
                {t("wish.assistant")}
              </Button>
            )}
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
  const whole = mine.filter((w) => !w.step);
  const lost = mine.filter((w) => w.step && !steps.some((s) => s.id === w.step));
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
      {whole.length > 0 && <Whole project={project} wishes={whole} />}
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
