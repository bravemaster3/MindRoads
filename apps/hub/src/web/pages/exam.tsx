import { directionOf } from "@mindroads/i18n";
import {
  asksAboutText,
  historyOf,
  nameOfQuestion,
  newSitting,
  type Sitting,
} from "@mindroads/learning";
import { ExamPractice, ExamResult, ExamSitting } from "@mindroads/renderers";
import { Button, Info } from "@mindroads/ui";
import { useMemo, useState } from "react";
import {
  Link,
  data,
  useLoaderData,
  useNavigate,
  type LoaderFunctionArgs,
  type MetaFunction,
} from "react-router";
import { hub } from "../../server/context.ts";
import { examsOf, questionsAt } from "../../server/exams.ts";
import { readKept } from "../../server/kept.ts";
import { read } from "../../server/sharing.ts";
import { examPlace } from "../exam-place.ts";
import { keepSitting, useSittings } from "../exam-progress.ts";
import { about, localeIn, useT } from "../words.ts";

export const loader = async (asked: LoaderFunctionArgs) => {
  const { db, place, base, road } = await examPlace(asked);
  const { kind, part, key } = asked.params;
  const gone = () => data(null, { status: 404 }) as unknown as Error;
  if ((kind !== "paper" && kind !== "lesson") || !part) throw gone();
  const [set, questions, found] = await Promise.all([
    examsOf(db, place),
    questionsAt(db, place, kind, part),
    // For the titles of the lessons. Whether this person may read it is known by now.
    key ? readKept(db, key, place.owner) : read(asked.context.get(hub), place.roadmap),
  ]);
  if (!set || !found || questions.length === 0) throw gone();
  const { steps } = found.content;
  const step = kind === "lesson" ? steps[part] : undefined;
  if (kind === "lesson" && !step) throw gone();
  const used = new Set(questions.map((q) => q.paper));
  return {
    base,
    road,
    part,
    lesson: step ? { id: step.id, title: step.title } : null,
    sortedBy: set.sortedBy,
    papers: set.papers.filter((p) => used.has(p.id)),
    questions: questions.map((q) => ({
      ...q,
      images: q.images?.map((name) => `${base}/exams/picture/${name}`),
    })),
    titles: Object.fromEntries(
      questions.flatMap((q) => {
        const lesson = steps[q.lessons?.[0] ?? ""];
        return lesson ? [[lesson.id, lesson.title]] : [];
      }),
    ),
  };
};
export const meta: MetaFunction<typeof loader> = ({ matches, loaderData }) => [
  ...about(
    loaderData?.lesson?.title ?? loaderData?.papers[0]?.title ?? "",
    localeIn(matches).t("hub.exams"),
  ),
  ...(loaderData?.base.startsWith("/kept/") ? [{ name: "robots", content: "noindex" }] : []),
];

type Seen = ReturnType<typeof useLoaderData<typeof loader>>;
type Question = Seen["questions"][number];

export default function Exam() {
  const seen = useLoaderData<typeof loader>();
  const sittings = useSittings(seen.road.id);
  const language = { lang: seen.road.language, dir: directionOf(seen.road.language) };
  return (
    <div className="hub-page hub-reader">
      {seen.lesson ? (
        // The order depends on what this browser knows, so the server cannot give it.
        sittings && <Practice key={seen.part} seen={seen} sittings={sittings} language={language} />
      ) : (
        <Paper key={seen.part} seen={seen} sittings={sittings ?? []} language={language} />
      )}
    </div>
  );
}
interface Given {
  seen: Seen;
  sittings: Sitting[];
  language: { lang: string; dir: "ltr" | "rtl" };
}

const Practice = ({ seen, sittings, language }: Given) => {
  const { t } = useT();
  const navigate = useNavigate();
  const { base, road, lesson, papers, questions, sortedBy } = seen;
  // Missed and new ones first, and those about a text that is not here at the end.
  const [{ asked, start }] = useState(() => {
    const byName = new Map(questions.map((q) => [nameOfQuestion(q), q]));
    const said = historyOf(sittings, (x) => byName.get(x));
    const late = (q: Question) =>
      (said.get(nameOfQuestion(q)) ? 2 : 0) + (asksAboutText(q.text) ? 1 : 0);
    const order = [...questions].sort((a, b) => late(a) - late(b));
    const start = { ...newSitting(lesson!.title, order, null, new Date()), lesson: lesson!.id };
    return { asked: order, start };
  });
  return (
    <ExamPractice
      start={start}
      asked={asked}
      papers={papers}
      doubtOf={(q) => {
        const why = questions.find((x) => x.paper === q.paper && x.at === q.at)?.doubt;
        return why && t("sort.doubt", { by: sortedBy, why });
      }}
      onKeep={(s) => keepSitting(road.id, s)}
      back={t("lessonExam.back")}
      onBack={() => void navigate(`${base}/${lesson!.id}`)}
      say={t}
      language={language}
    />
  );
};

/** The usual pace of the exams that we know. */
const MINUTES = 1.5;
const Paper = ({ seen, sittings, language }: Given) => {
  const { t, locale } = useT();
  const { base, road, papers, questions, titles } = seen;
  const paper = papers[0]!;
  const [open, setOpen] = useState<string | null>(null);
  const mine = sittings.filter((s) => !s.lesson && s.questions.every((q) => q.paper === paper.id));
  const last = mine.at(-1);
  const sitting = mine.find((s) => s.id === open);
  const asked = useMemo(() => {
    const byName = new Map(questions.map((q) => [nameOfQuestion(q), q]));
    return (sitting?.questions ?? []).map((q) => byName.get(nameOfQuestion(q)));
  }, [sitting?.questions, questions]);
  const begin = (minutes: number | null) => {
    const next = newSitting(paper.title, questions, minutes, new Date());
    keepSitting(road.id, next);
    setOpen(next.id);
  };
  const minutes = Math.round(MINUTES * questions.length);
  const shared = { asked, say: t, language };
  return (
    <>
      <p className="hub-back">
        <Link to={`${base}/exams`}>{t("hub.exams.back")}</Link>
        <span lang={road.language}>{road.title}</span>
      </p>
      {!sitting ? (
        <>
          <div className="mr-headed">
            <h1 {...language}>{paper.title}</h1>
            <Info label={t("info.open")}>{t("hub.exams.how")}</Info>
          </div>
          <p>
            {t("exam.of", { count: questions.length })}{" "}
            {paper.url && (
              <a href={paper.url} target="_blank" rel="noreferrer">
                {t("exam.paper")}
              </a>
            )}
          </p>
          <div className="hub-buttons">
            {last && (
              <Button kind="primary" onClick={() => setOpen(last.id)}>
                {t(last.ended ? "hub.exams.result" : "hub.exams.goOn")}
              </Button>
            )}
            <Button kind={last ? "secondary" : "primary"} onClick={() => begin(minutes)}>
              {t("hub.exams.clock", { minutes })}
            </Button>
            <Button onClick={() => begin(null)}>{t("hub.exams.noClock")}</Button>
          </div>
        </>
      ) : sitting.ended ? (
        <>
          <ExamResult
            sitting={sitting}
            section="hub-panel"
            locale={locale}
            areaOf={(q) => questions.find((x) => x.paper === q.paper && x.at === q.at)?.area}
            lessonOf={(q) => {
              const lesson = questions.find((x) => x.paper === q.paper && x.at === q.at)
                ?.lessons?.[0];
              return (
                lesson &&
                titles[lesson] && (
                  <Link to={`${base}/${lesson}`}>
                    {t("exam.lesson", { title: titles[lesson] })}
                  </Link>
                )
              );
            }}
            {...shared}
          />
          <p>
            <Button onClick={() => setOpen(null)}>{t("hub.exams.again")}</Button>
          </p>
        </>
      ) : (
        <ExamSitting
          key={sitting.id}
          sitting={sitting}
          urlOf={() => paper.url}
          onKeep={(s) => keepSitting(road.id, s)}
          {...shared}
        />
      )}
    </>
  );
};
