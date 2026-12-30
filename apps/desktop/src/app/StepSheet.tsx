import type { Id, Link, Topic } from "@mindroads/format";
import { InlineText } from "@mindroads/renderers";
import { Button } from "@mindroads/ui";
import { useEffect, useRef, type ReactNode } from "react";
import { useT } from "../i18n.tsx";
import { setDone, useProgress } from "./progress.ts";

/** What the panel needs to know, whether the steps are written already or only planned. */
export interface Road {
  id: Id;
  numbers: ReadonlyMap<Id, number>;
  links: readonly Link[];
  steps: Record<
    Id,
    { id: Id; title: string; goal: string; minutes: number; topics?: readonly Topic[] | undefined }
  >;
}

/** What is behind one place on the map. The browser's own dialog keeps the focus and Escape right. */
export const StepSheet = ({
  road,
  stepId,
  topicId,
  next,
  onStep,
  onClose,
  children,
}: {
  road: Road;
  stepId: Id;
  topicId: Id | undefined;
  /** Where to go on, for a step that is finished. */
  next: { id: Id; title: string } | undefined;
  onStep: (id: Id) => void;
  onClose: () => void;
  /** Stands in the place of the start button while the step cannot be learned yet. */
  children?: ReactNode;
}) => {
  const { t } = useT();
  const progress = useProgress();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const { links, steps } = road;
  const step = steps[stepId]!;
  const named = (s: { id: Id; title: string }) => `${road.numbers.get(s.id)}. ${s.title}`;
  const done = new Set(progress.done[road.id]);
  const linked = (from: "from" | "to", to: "from" | "to") =>
    links.flatMap((l) => {
      const other = l[from] === stepId ? steps[l[to]] : undefined;
      return other ? [other] : [];
    });
  const [needs, opens] = [linked("to", "from"), linked("from", "to")];
  const isDone = done.has(stepId);
  const list = (title: string, items: typeof needs) =>
    items.length > 0 && (
      <section>
        <h3>{title}</h3>
        <ul>
          {items.map((s) => (
            <li key={s.id}>
              <button type="button" className="mr-link" onClick={() => onStep(s.id)}>
                {named(s)}
              </button>
              {done.has(s.id) && <small> {t("lab.map.done")}</small>}
            </li>
          ))}
        </ul>
      </section>
    );
  return (
    <dialog
      ref={dialog}
      className="mr-sheet"
      aria-labelledby="sheet-title"
      onClose={onClose}
      onClick={(e) => {
        // The dialog itself is only hit on its backdrop, because the content fills it.
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      <div key={stepId}>
        <header>
          <h2 id="sheet-title">{named(step)}</h2>
          <Button kind="quiet" onClick={() => dialog.current?.close()}>
            {t("sheet.close")}
          </Button>
        </header>
        <p>
          {step.goal}. {t("step.minutes", { count: step.minutes })}
        </p>
        {children ?? (
          <div className="mr-sheet-actions">
            {isDone && next && (
              <a className="mr-go" href={`#/road/${road.id}/${next.id}`}>
                {t("road.continue", { title: named(next) })}
              </a>
            )}
            <a
              className={isDone && next ? "mr-plain" : "mr-go"}
              href={`#/road/${road.id}/${stepId}`}
            >
              {t(isDone ? "sheet.again" : progress.open[stepId] ? "sheet.continue" : "sheet.start")}
            </a>
            <Button onClick={() => setDone(road.id, stepId, !isDone)}>
              {t(isDone ? "sheet.notDone" : "sheet.known")}
            </Button>
          </div>
        )}
        {step.topics && (
          <section>
            <h3>{t("sheet.topics")}</h3>
            {step.topics.map((topic) => (
              <details key={topic.id} open={topic.id === topicId}>
                <summary>{topic.label}</summary>
                <p>
                  <InlineText text={topic.detail} />
                </p>
              </details>
            ))}
          </section>
        )}
        {list(t("sheet.needs"), needs)}
        {list(t("sheet.opens"), opens)}
      </div>
    </dialog>
  );
};
