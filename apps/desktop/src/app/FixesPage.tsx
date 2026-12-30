import { changesIn, plannedSteps, waitingFixes, type Fix, type Project } from "@mindroads/engine";
import type { Block } from "@mindroads/format";
import { VisualView } from "@mindroads/renderers";
import { Button } from "@mindroads/ui";
import { useT } from "../i18n.tsx";
import { leave, take, useAssistant } from "./assistant.ts";

const Lines = ({ title, lines, kind }: { title: string; lines: string[]; kind: "del" | "ins" }) => {
  const Tag = kind;
  return (
    <div className="mr-fix-side" data-kind={kind}>
      <h4>{title}</h4>
      {lines.map((line, i) => (
        <Tag key={i}>{line}</Tag>
      ))}
    </div>
  );
};
const Drawing = ({ block, dark }: { block: Block; dark: boolean }) => {
  const { t, locale } = useT();
  return block.type === "visual" ? (
    <VisualView visual={block.visual} altText={block.altText} dark={dark} locale={locale} say={t} />
  ) : null;
};

const One = ({ roadmap, fix, dark }: { roadmap: string; fix: Fix; dark: boolean }) => {
  const { t } = useT();
  const { gone, came } = changesIn(fix);
  const drawn = fix.before.type === "visual";
  return (
    <li className="mr-fix">
      <p>
        <strong>{t(`check.${fix.weight}`)}</strong> {fix.reason}
      </p>
      <div className="mr-fix-both">
        {gone.length > 0 && <Lines title={t("check.before")} lines={gone} kind="del" />}
        {came.length > 0 && <Lines title={t("check.after")} lines={came} kind="ins" />}
      </div>
      {drawn && (
        <details open={gone.length + came.length === 0}>
          <summary>{t("check.drawings")}</summary>
          <div className="mr-fix-both">
            <Drawing block={fix.before} dark={dark} />
            <Drawing block={fix.after} dark={dark} />
          </div>
        </details>
      )}
      <div className="mr-sheet-actions">
        <Button kind="primary" onClick={() => void take(roadmap, [fix.id])}>
          {t("check.take")}
        </Button>
        <Button onClick={() => void leave(roadmap, [fix.id])}>{t("check.leave")}</Button>
      </div>
    </li>
  );
};

/** What the assistant proposes, lesson by lesson, before and after. */
export const FixesPage = ({ project, dark }: { project: Project; dark: boolean }) => {
  const { t, locale } = useT();
  const { id } = project;
  const check = useAssistant().checks[id];
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  // A lesson that was changed since is not what the assistant read.
  const waiting = waitingFixes(check, project);
  const lessons = plannedSteps(project).flatMap((step, i) => {
    const fixes = waiting.filter((f) => f.step === step.id);
    const looked = check?.looked[step.id];
    return fixes.length || looked ? [{ step, number: i + 1, fixes, looked }] : [];
  });
  return (
    <main className="mr-page">
      <a className="mr-back" href={`#/road/${id}`}>
        {t("step.toMap")}
      </a>
      <h1 className="mr-display">{t("check.found")}</h1>
      <p>{t("check.foundNote")}</p>
      {lessons.length === 0 && <p role="status">{t("check.nothing")}</p>}
      {waiting.length > 1 && (
        <Button
          onClick={() =>
            void take(
              id,
              waiting.map((f) => f.id),
            )
          }
        >
          {t("check.takeAll", { count: waiting.length })}
        </Button>
      )}
      {lessons.map(({ step, number, fixes, looked }) => (
        <section key={step.id} className="mr-card-plain mr-fixes" id={step.id}>
          <h2>
            <a href={`#/road/${id}/${step.id}`}>
              {number}. {step.title}
            </a>
          </h2>
          {looked && (
            <p className="mr-note">
              {t("check.by", { name: looked.by, date: date.format(new Date(looked.at)) })}{" "}
              {looked.note}
            </p>
          )}
          {fixes.length > 0 ? (
            <ul>
              {fixes.map((fix) => (
                <One key={fix.id} roadmap={id} fix={fix} dark={dark} />
              ))}
            </ul>
          ) : (
            <p>{t("check.noneLeft")}</p>
          )}
        </section>
      ))}
    </main>
  );
};
