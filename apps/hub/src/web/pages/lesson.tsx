import { sourcesUsedBy } from "@mindroads/format";
import { Way } from "@mindroads/ui";
import { useEffect, useState } from "react";
import {
  Link,
  data,
  useLoaderData,
  useNavigate,
  useActionData,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from "react-router";
import { hub } from "../../server/context.ts";
import { examsOf } from "../../server/exams.ts";
import { ShareError, read } from "../../server/sharing.ts";
import { say, solve, takeBack, threadsOf } from "../../server/talk.ts";
import { wishesAt } from "../../server/wishes.ts";
import { LessonExams, Wishes } from "../lesson-more.tsx";
import { finishLesson, openLesson } from "../progress.ts";
import { LessonText } from "../reader.tsx";
import { named, personOf, signedIn, textOf } from "../server.ts";
import { Talk } from "../talk.tsx";
import { actOnWish } from "../wish-action.ts";
import { about, useT } from "../words.ts";
import { versionIn } from "./road.tsx";

export const loader = async ({ request, params, context }: LoaderFunctionArgs) => {
  const parts = context.get(hub);
  const [found, person] = await Promise.all([
    read(parts, params["id"]!, versionIn(request)),
    personOf({ request, context }),
  ]);
  const id = params["step"]!;
  const step = found && Object.hasOwn(found.content.steps, id) ? found.content.steps[id] : null;
  if (!found || !step) throw data(null, { status: 404 }) as unknown as Error;
  const { content, card, shown } = found;
  const order = content.roadmap.stages.flatMap((s) => s.stepIds);
  const at = order.indexOf(id);
  const link = (i: number) => {
    const other = content.steps[order[i] ?? ""];
    return other ? { id: other.id, title: `${i + 1}. ${other.title}` } : null;
  };
  const used = sourcesUsedBy(step);
  const place = { owner: found.keeperId, roadmap: card.id, shared: true };
  const [threads, exams, wishes] = await Promise.all([
    threadsOf(parts.db, card.id, id),
    examsOf(parts.db, place),
    wishesAt(parts.db, found.keeperId, card.id, id, person?.profile.id ?? null),
  ]);
  return {
    road: { id: card.id, title: content.roadmap.title, language: content.roadmap.language },
    step,
    sources: Object.fromEntries(Object.entries(content.sources).filter(([key]) => used.has(key))),
    number: at + 1,
    before: link(at - 1),
    next: link(at + 1),
    at: shown === card.version ? "" : `?version=${shown}`,
    version: card.version,
    keeper: found.keeperId,
    me: person && { id: person.profile.id, name: person.profile.name },
    threads,
    exams: exams?.lessons[id] ?? 0,
    wishes,
  };
};
export const action = async (asked: ActionFunctionArgs) => {
  const person = await signedIn(asked);
  const { db, store } = asked.context.get(hub);
  const found = await read({ db, store }, asked.params["id"]!);
  const step = asked.params["step"]!;
  if (!found || !Object.hasOwn(found.content.steps, step))
    throw data(null, { status: 404 }) as unknown as Error;
  const form = await asked.request.formData();
  const act = textOf(form, "do");
  const comment = textOf(form, "comment");
  if (act === "solve") await solve(db, person.profile.id, comment);
  if (act === "takeBack") await takeBack(db, person.profile.id, comment);
  const about = {
    keeper: found.keeperId,
    roadmap: found.card.id,
    step,
    path: `/road/${found.card.id}/${step}`,
  };
  const at = act === "say" ? "talk" : "wish";
  try {
    if (await actOnWish(asked, form, person.profile, about)) return { problem: null, at };
    if (act === "say")
      await say(db, await named(asked, person.profile, form), {
        road: found.card.id,
        step,
        number: found.card.version,
        body: textOf(form, "body"),
        thread: textOf(form, "thread") || undefined,
      });
  } catch (error) {
    if (error instanceof ShareError) return data({ problem: error.problem, at }, { status: 400 });
    throw error;
  }
  return { problem: null, at };
};
export const meta: MetaFunction<typeof loader> = ({ loaderData }) =>
  loaderData ? about(loaderData.step.title, loaderData.step.goal) : [];

export default function Lesson() {
  const { step } = useLoaderData<typeof loader>();
  // A new lesson begins anew, also when it comes after a test.
  return <Reader key={step.id} />;
}

const Reader = () => {
  const { t } = useT();
  const navigate = useNavigate();
  const {
    road,
    step,
    sources,
    number,
    before,
    next,
    at,
    version,
    keeper,
    me,
    threads,
    exams,
    wishes,
  } = useLoaderData<typeof loader>();
  const did = useActionData<typeof action>();
  const said =
    did?.problem &&
    t(did.problem === "invalid" ? "hub.signIn.failed" : `hub.problem.${did.problem}`);
  const [testing, setTesting] = useState(false);
  useEffect(() => openLesson(road.id, step.id), [road.id, step.id]);
  const finish = () => {
    finishLesson(road.id, step.id);
    void navigate(next ? `/road/${road.id}/${next.id}${at}` : `/road/${road.id}${at}`);
  };
  return (
    <div className="hub-page hub-reader">
      <p className="hub-back">
        <Link to={`/road/${road.id}${at}`}>{t("step.toMap")}</Link>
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
        <LessonExams to={`/road/${road.id}/exams/lesson/${step.id}`} count={exams} />
      </LessonText>
      <nav className="hub-onward" aria-label={t("step.onward")}>
        {before && (
          <Link
            to={`/road/${road.id}/${before.id}${at}`}
            aria-label={t("step.before", { title: before.title })}
          >
            <Way to="before" title={before.title} word={t("step.beforeWord")} />
          </Link>
        )}
        {next && (
          <Link
            to={`/road/${road.id}/${next.id}${at}`}
            aria-label={t("step.next", { title: next.title })}
          >
            <Way to="next" title={next.title} word={t("step.nextWord")} />
          </Link>
        )}
      </nav>
      {!testing && (
        <>
          <Wishes
            wishes={wishes}
            me={me !== null}
            keeps={me?.id === keeper}
            named={Boolean(me?.name)}
            problem={(did?.at === "wish" && said) || null}
          />
          <p>
            <Link to={`/road/${road.id}/suggest?step=${step.id}`}>{t("hub.suggest")}</Link>
          </p>
          <Talk
            threads={threads}
            road={road.id}
            me={me?.id ?? null}
            named={Boolean(me?.name)}
            keeper={keeper}
            version={version}
            problem={(did?.at === "talk" && said) || null}
          />
        </>
      )}
    </div>
  );
};
