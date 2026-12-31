import { sourcesUsedBy } from "@mindroads/format";
import { Way } from "@mindroads/ui";
import { useEffect, useState } from "react";
import {
  Link,
  data,
  useActionData,
  useLoaderData,
  useNavigate,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from "react-router";
import { hub } from "../../server/context.ts";
import { examsOf } from "../../server/exams.ts";
import { readKept } from "../../server/kept.ts";
import { ShareError } from "../../server/sharing.ts";
import { wishesAt } from "../../server/wishes.ts";
import { LessonExams, Wishes } from "../lesson-more.tsx";
import { finishLesson, openLesson } from "../progress.ts";
import { LessonText } from "../reader.tsx";
import { personOf, signedIn } from "../server.ts";
import { actOnWish } from "../wish-action.ts";
import { about, useT } from "../words.ts";

export const loader = async (asked: LoaderFunctionArgs) => {
  const { key, step: id } = asked.params as { key: string; step: string };
  const person = await personOf(asked);
  const found = await readKept(asked.context.get(hub).db, key, person?.profile.id ?? null);
  const step = found && Object.hasOwn(found.content.steps, id) ? found.content.steps[id] : null;
  if (!found || !step) throw data(null, { status: 404 }) as unknown as Error;
  const { roadmap, steps, sources } = found.content;
  const order = roadmap.stages.flatMap((s) => s.stepIds);
  const at = order.indexOf(id);
  const link = (i: number) => {
    const other = steps[order[i] ?? ""];
    return other ? { id: other.id, title: `${i + 1}. ${other.title}` } : null;
  };
  const used = sourcesUsedBy(step);
  const { db } = asked.context.get(hub);
  const { owner } = found;
  const [exams, wishes] = await Promise.all([
    examsOf(db, { owner, roadmap: roadmap.id, shared: false }),
    wishesAt(db, owner, roadmap.id, id, person?.profile.id ?? null),
  ]);
  return {
    key,
    road: { id: roadmap.id, title: roadmap.title, language: roadmap.language },
    step,
    sources: Object.fromEntries(Object.entries(sources).filter(([s]) => used.has(s))),
    number: at + 1,
    before: link(at - 1),
    next: link(at + 1),
    exams: exams?.lessons[id] ?? 0,
    wishes,
    mine: found.mine,
    me: person && { name: person.profile.name },
  };
};
export const action = async (asked: ActionFunctionArgs) => {
  const { profile } = await signedIn(asked);
  const { key, step } = asked.params as { key: string; step: string };
  const found = await readKept(asked.context.get(hub).db, key, profile.id);
  if (!found || !Object.hasOwn(found.content.steps, step))
    throw data(null, { status: 404 }) as unknown as Error;
  try {
    await actOnWish(asked, await asked.request.formData(), profile, {
      keeper: found.owner,
      roadmap: found.content.roadmap.id,
      step,
      path: `/kept/${key}/${step}`,
    });
  } catch (error) {
    if (error instanceof ShareError) return data({ problem: error.problem }, { status: 400 });
    throw error;
  }
  return { problem: null };
};
export const meta: MetaFunction<typeof loader> = ({ loaderData }) => [
  ...(loaderData ? about(loaderData.step.title) : []),
  { name: "robots", content: "noindex" },
];

export default function KeptLesson() {
  const { step } = useLoaderData<typeof loader>();
  return <Reader key={step.id} />;
}

const Reader = () => {
  const { t } = useT();
  const navigate = useNavigate();
  const { key, road, step, sources, number, before, next, exams, wishes, mine, me } =
    useLoaderData<typeof loader>();
  const problem = useActionData<typeof action>()?.problem;
  const [testing, setTesting] = useState(false);
  useEffect(() => openLesson(road.id, step.id), [road.id, step.id]);
  const finish = () => {
    finishLesson(road.id, step.id);
    void navigate(next ? `/kept/${key}/${next.id}` : `/kept/${key}`);
  };
  return (
    <div className="hub-page hub-reader">
      <p className="hub-back">
        <Link to={`/kept/${key}`}>{t("step.toMap")}</Link>
        <span lang={road.language}>{road.title}</span>
      </p>
      <LessonText
        step={step}
        sources={sources}
        number={number}
        language={road.language}
        testing={testing}
        onTest={setTesting}
        onFinish={finish}
      >
        <LessonExams to={`/kept/${key}/exams/lesson/${step.id}`} count={exams} />
      </LessonText>
      <nav className="hub-onward" aria-label={t("step.onward")}>
        {before && (
          <Link
            to={`/kept/${key}/${before.id}`}
            aria-label={t("step.before", { title: before.title })}
          >
            <Way to="before" title={before.title} word={t("step.beforeWord")} />
          </Link>
        )}
        {next && (
          <Link to={`/kept/${key}/${next.id}`} aria-label={t("step.next", { title: next.title })}>
            <Way to="next" title={next.title} word={t("step.nextWord")} />
          </Link>
        )}
      </nav>
      {!testing && (
        <Wishes
          wishes={wishes}
          me={me !== null}
          keeps={mine}
          named={Boolean(me?.name)}
          problem={
            problem
              ? t(problem === "invalid" ? "hub.signIn.failed" : `hub.problem.${problem}`)
              : null
          }
        />
      )}
    </div>
  );
};
