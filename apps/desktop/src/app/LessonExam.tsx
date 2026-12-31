import { codeOf, questionsOfLesson, type Project } from "@mindroads/engine";
import type { Id, Step } from "@mindroads/format";
import {
  asksAboutText,
  historyOf,
  nameOfQuestion,
  newSitting,
  type Sitting,
} from "@mindroads/learning";
import { ExamPractice } from "@mindroads/renderers";
import { Button } from "@mindroads/ui";
import { useMemo, useState } from "react";
import { useT } from "../i18n.tsx";
import { keepSitting, useExams } from "./exams.ts";
import { questionsOf, usePictures } from "./papers.ts";
import type { languageOf } from "./Reading.tsx";
import { useSortings } from "./sortings.ts";

const useQuestions = (roadmap: Id, step: Id, project: Project | undefined) => {
  const sortings = useSortings();
  const { papers, sittings } = useExams(roadmap, project);
  const sorting = sortings[roadmap];
  const all = useMemo(() => questionsOf(papers), [papers]);
  const questions = useMemo(() => questionsOfLesson(sorting, step, all), [sorting, step, all]);
  const history = useMemo(() => {
    // An answer counts in every paper that has the same question.
    const byName = new Map(all.map((q) => [nameOfQuestion(q), q]));
    const said = historyOf(sittings, (x) => byName.get(x));
    return new Map([...said].map(([name, right]) => [codeOf(byName.get(name)!), right]));
  }, [sittings, all]);
  return { papers, questions, history, sorting };
};

/** At the end of a lesson. It is not there while no question belongs to it. */
export const LessonExamCard = ({
  roadmap,
  step,
  project,
  onOpen,
}: {
  roadmap: Id;
  step: Id;
  project: Project | undefined;
  onOpen: () => void;
}) => {
  const { t } = useT();
  const { questions, history } = useQuestions(roadmap, step, project);
  if (questions.length === 0) return null;
  const right = questions.filter((q) => history.get(codeOf(q))).length;
  return (
    <section className="mr-card-plain mr-lessonexam">
      <h2>{t("lessonExam.title")}</h2>
      <p>
        {t("lessonExam.have", { count: questions.length })}
        {right > 0 && ` ${t("lessonExam.right", { count: right })}`}
      </p>
      <Button kind="primary" onClick={onOpen}>
        {t("lessonExam.open")}
      </Button>
    </section>
  );
};

export const LessonExam = ({
  roadmap,
  step,
  project,
  language,
  onBack,
}: {
  roadmap: Id;
  step: Step;
  project: Project | undefined;
  language: ReturnType<typeof languageOf>;
  onBack: () => void;
}) => {
  const { t } = useT();
  const { papers, questions, history, sorting } = useQuestions(roadmap, step.id, project);
  usePictures(roadmap, project);
  // The order of the beginning, so that no answer moves the questions. Missed and new ones first,
  // and those about a text that is not here at the end.
  const [begin] = useState(() => {
    const late = new Map(
      questions.map((q) => [
        codeOf(q),
        (history.get(codeOf(q)) ? 2 : 0) + (asksAboutText(q.text) ? 1 : 0),
      ]),
    );
    const order = questions.map(codeOf).sort((a, b) => late.get(a)! - late.get(b)!);
    const byCode = new Map(questions.map((q) => [codeOf(q), q]));
    const asked = order.map((code) => byCode.get(code)!);
    const start: Sitting = {
      ...newSitting(step.title, asked, null, new Date()),
      lesson: step.id,
    };
    return { order, start };
  });
  const asked = useMemo(() => {
    const byCode = new Map(questions.map((q) => [codeOf(q), q]));
    return begin.order.flatMap((code) => byCode.get(code) ?? []);
  }, [questions, begin]);
  return (
    <ExamPractice
      start={begin.start}
      asked={asked}
      papers={papers}
      doubtOf={(q) => {
        const why = sorting?.homes[codeOf({ ...q, options: [...q.options] })]?.doubt;
        return why && t("sort.doubt", { by: sorting?.by ?? "", why });
      }}
      onKeep={(s) => keepSitting(roadmap, s)}
      back={t("lessonExam.back")}
      onBack={onBack}
      say={t}
      language={language}
    />
  );
};
