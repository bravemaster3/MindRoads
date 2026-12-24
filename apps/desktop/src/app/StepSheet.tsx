import type { Content, Id } from "@mindroads/format";
import { InlineText } from "@mindroads/renderers";
import { Button } from "@mindroads/ui";
import { useEffect, useRef } from "react";
import { useT } from "../i18n.tsx";
import { stepHref } from "./Home.tsx";
import { setDone, useProgress } from "./progress.ts";

/** What is behind one place on the map. The browser's own dialog keeps the focus and Escape right. */
export const StepSheet = ({
  content,
  stepId,
  topicId,
  onStep,
  onClose,
}: {
  content: Content;
  stepId: Id;
  topicId: Id | undefined;
  onStep: (id: Id) => void;
  onClose: () => void;
}) => {
  const { t } = useT();
  const progress = useProgress();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const { roadmap, steps } = content;
  const step = steps[stepId]!;
  const done = new Set(progress.done[roadmap.id]);
  const linked = (from: "from" | "to", to: "from" | "to") =>
    roadmap.links.filter((l) => l[from] === stepId).map((l) => steps[l[to]]!);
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
                {s.title}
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
          <h2 id="sheet-title">{step.title}</h2>
          <Button kind="quiet" onClick={() => dialog.current?.close()}>
            {t("sheet.close")}
          </Button>
        </header>
        <p>
          {step.goal}. {t("step.minutes", { count: step.minutes })}
        </p>
        <div className="mr-sheet-actions">
          <a className="mr-go" href={stepHref(content, stepId)}>
            {t(isDone ? "sheet.again" : progress.open[stepId] ? "sheet.continue" : "sheet.start")}
          </a>
          <Button onClick={() => setDone(roadmap.id, stepId, !isDone)}>
            {t(isDone ? "sheet.notDone" : "sheet.known")}
          </Button>
        </div>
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
