import { sourcesUsedBy } from "@mindroads/format";
import { directionOf } from "@mindroads/i18n";
import { helpFor } from "@mindroads/learning";
import { StepTest, StepView, isQuestion, type HelpRule } from "@mindroads/renderers";
import { Button } from "@mindroads/ui";
import { useEffect, useMemo, useState } from "react";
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
import { ShareError, read } from "../../server/sharing.ts";
import { say, solve, takeBack, threadsOf } from "../../server/talk.ts";
import { useDark } from "../dark.ts";
import { finishLesson, openLesson } from "../progress.ts";
import { named, personOf, signedIn, textOf } from "../server.ts";
import { Talk } from "../talk.tsx";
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
    threads: await threadsOf(parts.db, card.id, id),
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
  if (act === "say")
    try {
      await say(db, await named(asked, person.profile, form), {
        road: found.card.id,
        step,
        number: found.card.version,
        body: textOf(form, "body"),
        thread: textOf(form, "thread") || undefined,
      });
    } catch (error) {
      if (error instanceof ShareError) return data({ problem: error.problem }, { status: 400 });
      throw error;
    }
  return { problem: null };
};
export const meta: MetaFunction<typeof loader> = ({ loaderData }) =>
  loaderData ? about(loaderData.step.title, loaderData.step.goal) : [];

const coach: HelpRule = (now) => helpFor("coach", now);

export default function Lesson() {
  const { step } = useLoaderData<typeof loader>();
  // A new lesson begins anew, also when it comes after a test.
  return <Reader key={step.id} />;
}

const Reader = () => {
  const { t, locale } = useT();
  const navigate = useNavigate();
  const isDark = useDark();
  const { road, step, sources, number, before, next, at, version, keeper, me, threads } =
    useLoaderData<typeof loader>();
  const problem = useActionData<typeof action>()?.problem ?? null;
  const [testing, setTesting] = useState(false);
  useEffect(() => openLesson(road.id, step.id), [road.id, step.id]);
  const look = useMemo(
    () => ({
      number,
      dark: isDark,
      locale,
      say: t,
      language: { lang: road.language, dir: directionOf(road.language) },
    }),
    [number, isDark, locale, t, road.language],
  );
  const questions = useMemo(
    () => step.blocks.filter(isQuestion).map((block) => ({ block, claims: step.claims })),
    [step],
  );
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
      {testing ? (
        <StepTest
          questions={questions}
          look={look}
          help={coach}
          words={{
            allRight: t("test.allRight"),
            missed: t("test.missed"),
            finish: t("test.finish"),
          }}
          onAnswer={() => undefined}
          onDone={finish}
          onBack={() => setTesting(false)}
        />
      ) : (
        <StepView step={step} sources={sources} look={look}>
          {questions.length > 0 && (
            <section className="hub-test">
              <h2>{t("test.title")}</h2>
              <p>{t("test.intro", { count: questions.length })}</p>
              <Button kind="primary" onClick={() => setTesting(true)}>
                {t("test.start")}
              </Button>
            </section>
          )}
          <p>
            <Button kind={questions.length > 0 ? "quiet" : "primary"} onClick={finish}>
              {t(questions.length > 0 ? "test.without" : "step.finish")}
            </Button>
          </p>
        </StepView>
      )}
      <nav className="hub-row hub-onward" aria-label={t("step.onward")}>
        {before && (
          <Link to={`/road/${road.id}/${before.id}${at}`}>
            {t("step.before", { title: before.title })}
          </Link>
        )}
        {next && (
          <Link to={`/road/${road.id}/${next.id}${at}`}>
            {t("step.next", { title: next.title })}
          </Link>
        )}
      </nav>
      {!testing && (
        <>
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
            problem={
              problem && t(problem === "invalid" ? "hub.signIn.failed" : `hub.problem.${problem}`)
            }
          />
        </>
      )}
    </div>
  );
};
