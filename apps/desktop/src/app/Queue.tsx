import {
  dropAddition,
  dropRevision,
  dropWish,
  plannedSteps,
  questionsOf,
  stopChecking,
  stopRewriting,
  upcoming,
  type Project,
  type Question,
  type Task,
} from "@mindroads/engine";
import type { Id } from "@mindroads/format";
import { Button, Notice } from "@mindroads/ui";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { useT } from "../i18n.tsx";
import { useAsides, useProjectNames, waitingPieces } from "./asides.ts";
import { languageIn } from "@mindroads/i18n";
import { CODE_LANGUAGES } from "./languages.ts";
import type { Entry } from "./library.ts";
import {
  edit,
  editNow,
  leaveCode,
  minutesFor,
  pause,
  readIn,
  leaveTold,
  leaveWord,
  resume,
  run,
  stopSorting,
  useMaker,
} from "./maker.ts";
import { nameOf } from "./models.ts";
import { showQueue, useQueueOpen } from "./SeeQueue.tsx";
import { useSortings } from "./sortings.ts";
import { Working } from "./Working.tsx";

/** The same kind of work on the same roadmap, one after the other, is one line. */
interface Row {
  key: string;
  roadmap: Id;
  title: string;
  /** Names of the lessons, when there are several. */
  steps: string[];
  note?: string | undefined;
  /** Lessons that the model writes, for the time it takes. */
  lessons: number;
  act?: { label: string; run: () => void } | undefined;
  /** Can go before the roadmaps that stand in front of it. */
  movable: boolean;
}

const useRows = () => {
  const { t, locale } = useT();
  const maker = useMaker();
  const asides = useAsides();
  const sortings = useSortings();
  const named = useProjectNames();
  const { projects, contents, running, job, aside, ahead } = maker;
  return useMemo(() => {
    const names = new Map(projects.map((p) => [p.id, named(p)]));
    const stepTitle = (p: Project | undefined, id: Id | undefined) =>
      (p && plannedSteps(p).find((s) => s.id === id)?.title) ?? "";
    const { wishes, asked, told, texts, terms } = waitingPieces(asides, projects, contents);
    const rows: Row[] = [];
    const taskRow = (group: Task[], current: boolean): Row => {
      const { roadmap, kind, auto } = group[0]!;
      const p = names.get(roadmap);
      const titles = group.map((x) => stepTitle(p, x.step));
      const one = titles.length === 1;
      const own = kind === "improve" && !auto;
      // Only what is being made now has to be stopped for it. Anything else goes on.
      const rewriting = auto && running === roadmap && job !== null && job.kind !== "write";
      const change = (act: (p: Project) => Project) =>
        void (current || rewriting ? editNow : edit)(roadmap, act);
      return {
        key: `${roadmap} ${kind} ${group[0]!.step} ${current}`,
        roadmap,
        title:
          kind === "plan"
            ? t("queue.plan")
            : kind === "extend" || kind === "read" || kind === "replan"
              ? t(`queue.${kind}`)
              : kind === "example"
                ? t("queue.example", { count: titles.length })
                : t(
                    one
                      ? kind === "write"
                        ? "queue.write"
                        : "queue.rewrite"
                      : kind === "write"
                        ? "queue.writeMany"
                        : "queue.rewriteMany",
                    one ? { title: titles[0]! } : { count: titles.length },
                  ),
        steps: one && kind !== "example" ? [] : titles,
        note:
          kind === "extend"
            ? p?.addition?.wish
            : kind === "replan"
              ? p?.revision?.wish
              : kind === "improve"
                ? p?.wishes[group[0]!.step!]?.text
                : undefined,
        lessons: kind === "write" || kind === "improve" ? group.length : 0,
        act:
          kind === "extend"
            ? { label: t("change.cancel"), run: () => change(dropAddition) }
            : kind === "replan"
              ? { label: t("change.cancel"), run: () => change(dropRevision) }
              : kind === "example"
                ? { label: t("change.cancel"), run: () => change(stopChecking) }
                : own
                  ? {
                      label: t("change.cancel"),
                      run: () => change((x) => group.reduce((y, g) => dropWish(y, g.step!), x)),
                    }
                  : auto
                    ? { label: t("all.stop"), run: () => change(stopRewriting) }
                    : { label: t("make.pause"), run: () => void pause(roadmap) },
        movable: kind === "write" || auto === true,
      };
    };
    const tasks = upcoming(projects, { running, ahead, job });
    // What is made beside the lessons goes first, but not before what runs already.
    if (job && tasks[0]) rows.push(taskRow([tasks.shift()!], true));
    for (const wish of asked)
      rows.push({
        key: `word ${wish.word} ${wish.sentence}`,
        roadmap: wish.roadmap,
        title: t("queue.word", { word: wish.word }),
        steps: [],
        lessons: 0,
        act: { label: t("queue.leave"), run: () => void leaveWord(wish) },
        movable: false,
      });
    for (const wish of told)
      rows.push({
        key: `tell ${wish.block}`,
        roadmap: wish.roadmap,
        title: t("queue.tell"),
        steps: [],
        note: wish.prompt,
        lessons: 0,
        act: { label: t("queue.leave"), run: () => void leaveTold(wish.block) },
        movable: false,
      });
    for (const wish of wishes)
      rows.push({
        key: `code ${wish.to} ${wish.snippet.source}`,
        roadmap: wish.roadmap,
        title: t("queue.code", { language: CODE_LANGUAGES[wish.to] ?? wish.to }),
        steps: [],
        note: wish.shows,
        lessons: 0,
        act: { label: t("queue.leave"), run: () => void leaveCode(wish) },
        movable: false,
      });
    if (texts) {
      const language = languageIn(locale)(texts.language);
      const names = texts.parts.map((x) =>
        x === "map" || x === "words" ? t(`queue.${x}`) : x.title,
      );
      rows.push({
        key: "texts",
        roadmap: texts.roadmap,
        title: t("queue.translate", { language }),
        steps: names,
        lessons: 0,
        act: texts.chosen
          ? { label: t("lang.showOriginal"), run: () => void readIn(texts.roadmap, null) }
          : undefined,
        movable: false,
      });
    }
    if (terms)
      rows.push({
        key: "terms",
        roadmap: terms.roadmap,
        title: t("queue.terms", { language: languageIn(locale)(terms.language) }),
        steps: terms.parts.map((x) => x.title),
        lessons: 0,
        movable: false,
      });
    let group: Task[] = [];
    const close = () => {
      if (group.length) rows.push(taskRow(group, false));
      group = [];
    };
    for (const task of tasks) {
      const [first] = group;
      const own = task.kind === "improve" && !task.auto;
      if (
        first &&
        (first.roadmap !== task.roadmap ||
          first.kind !== task.kind ||
          first.auto !== task.auto ||
          own)
      )
        close();
      group.push(task);
    }
    close();
    for (const { roadmap, open, with: who } of Object.values(sortings))
      if (open && who === "model" && projects.some((p) => p.id === roadmap))
        // Last in line, but in front while it is the one that runs.
        rows[running === roadmap && aside?.kind === "sort" ? "unshift" : "push"]({
          key: `sort ${roadmap}`,
          roadmap,
          title: t("queue.sort"),
          steps: [],
          lessons: 0,
          act: { label: t("sort.stop"), run: () => void stopSorting(roadmap) },
          movable: false,
        });
    const questions = projects.flatMap((p) => questionsOf(p));
    return {
      rows,
      questions,
      names,
      stepTitle,
      // Between two jobs nothing runs for a moment, and the first one is next.
      busy: running !== null && (job !== null || aside !== null),
    };
  }, [projects, contents, running, job, aside, ahead, asides, sortings, named, t, locale]);
};

const Asks = ({
  question: q,
  title,
  step,
}: {
  question: Question;
  title: string;
  step: string;
}) => {
  const { t } = useT();
  const href = `#/road/${q.roadmap}${q.kind === "version" ? `/${q.step}` : ""}`;
  return (
    <li>
      <p>
        <strong>{t(`queue.ask.${q.kind}`, { title: step })}</strong>
        <small>{title}</small>
      </p>
      <div className="mr-sheet-actions">
        {q.kind === "paused" && (
          <Button onClick={() => void run(q.roadmap)}>{t("make.goOn")}</Button>
        )}
        <a className="mr-link" href={href} onClick={() => showQueue(false)}>
          {t("queue.open")}
        </a>
      </div>
    </li>
  );
};

const Sheet = ({ entries }: { entries: Entry[] }) => {
  const { t } = useT();
  const maker = useMaker();
  const { rows, questions, names, stepTitle, busy } = useRows();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const titleOf = (id: Id) =>
    names.get(id)?.scope?.title ??
    names.get(id)?.request.topic ??
    entries.find((e) => e.content.roadmap.id === id)?.content.roadmap.title ??
    "";
  const minutes = minutesFor(
    maker,
    rows.reduce((n, r) => n + r.lessons, 0),
  );
  const { aside, job, problem } = maker;
  const lessons = rows.some((r) => r.lessons > 0);
  const line = (r: Row, i: number, extra?: ReactNode) => (
    <li key={r.key} aria-current={busy && i === 0 ? "step" : undefined}>
      <p>
        <strong>{r.title}</strong>
        <small>{titleOf(r.roadmap)}</small>
      </p>
      {r.note && <p className="mr-queue-note">{r.note}</p>}
      {extra}
      {r.steps.length > 0 && (
        <details>
          <summary>{t("queue.which", { count: r.steps.length })}</summary>
          <ol>
            {r.steps.map((s, n) => (
              <li key={n}>{s}</li>
            ))}
          </ol>
        </details>
      )}
      <div className="mr-sheet-actions">
        {r.movable && rows.slice(busy ? 1 : 0, i).some((x) => x.roadmap !== r.roadmap) && (
          <Button onClick={() => void run(r.roadmap, true)}>{t("queue.first")}</Button>
        )}
        {r.act && <Button onClick={r.act.run}>{r.act.label}</Button>}
      </div>
    </li>
  );
  return (
    <dialog
      ref={dialog}
      className="mr-sheet mr-queue"
      aria-labelledby="queue-title"
      onClose={() => showQueue(false)}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      <div>
        <header>
          <h2 id="queue-title">{t("queue.title")}</h2>
          <Button kind="quiet" onClick={() => dialog.current?.close()}>
            {t("sheet.close")}
          </Button>
        </header>
        {problem && (
          <Notice tone="error">
            <p>{t("make.problem", { reason: problem.reason })}</p>
            <Button onClick={resume}>{t("make.again")}</Button>
          </Notice>
        )}
        {rows.length === 0 ? (
          <p>{t("queue.empty")}</p>
        ) : (
          <>
            <p>
              {t("queue.intro", { model: maker.model ? nameOf(maker.model) : t("lang.aModel") })}{" "}
              {lessons && minutes !== null && t("queue.time", { minutes })}
            </p>
            {busy && (
              <section>
                <h3>{t("queue.now")}</h3>
                <ol className="mr-queue-list">
                  {line(
                    rows[0]!,
                    0,
                    job ? (
                      <Working job={job} />
                    ) : (
                      (aside?.kind === "texts" || aside?.kind === "sort") && (
                        <p>
                          {t("queue.part", {
                            percent: Math.round((100 * aside.done) / aside.total),
                          })}
                        </p>
                      )
                    ),
                  )}
                </ol>
              </section>
            )}
            {rows.length > (busy ? 1 : 0) && (
              <section>
                <h3>{t("queue.next")}</h3>
                <ol className="mr-queue-list" data-numbered>
                  {rows.map((r, i) => (busy && i === 0 ? null : line(r, i)))}
                </ol>
              </section>
            )}
          </>
        )}
        {questions.length > 0 && (
          <section>
            <h3>{t("queue.you")}</h3>
            <ul className="mr-queue-list">
              {questions.map((q) => (
                <Asks
                  key={`${q.roadmap} ${q.kind} ${q.step}`}
                  question={q}
                  title={titleOf(q.roadmap)}
                  step={stepTitle(names.get(q.roadmap), q.step)}
                />
              ))}
            </ul>
          </section>
        )}
      </div>
    </dialog>
  );
};

/** In the bar at the top of every page, as soon as there is something to know. */
export const Queue = ({ entries }: { entries: Entry[] }) => {
  const { t } = useT();
  const { rows, questions } = useRows();
  const open = useQueueOpen();
  const waiting = rows.reduce((n, r) => n + Math.max(1, r.steps.length), 0);
  return (
    <>
      {(waiting > 0 || questions.length > 0) && (
        <button type="button" className="mr-queue-open" onClick={() => showQueue(true)}>
          {waiting > 0
            ? t("queue.button", { count: waiting })
            : t("queue.buttonYou", { count: questions.length })}
        </button>
      )}
      {open && <Sheet entries={entries} />}
    </>
  );
};
