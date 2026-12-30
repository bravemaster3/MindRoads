import { sourcesUsedBy } from "@mindroads/format";
import { Way } from "@mindroads/ui";
import { useEffect, useState } from "react";
import {
  Link,
  data,
  useLoaderData,
  useNavigate,
  type LoaderFunctionArgs,
  type MetaFunction,
} from "react-router";
import { hub } from "../../server/context.ts";
import { readKept } from "../../server/kept.ts";
import { finishLesson, openLesson } from "../progress.ts";
import { LessonText } from "../reader.tsx";
import { personOf } from "../server.ts";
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
  return {
    key,
    road: { id: roadmap.id, title: roadmap.title, language: roadmap.language },
    step,
    sources: Object.fromEntries(Object.entries(sources).filter(([s]) => used.has(s))),
    number: at + 1,
    before: link(at - 1),
    next: link(at + 1),
  };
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
  const { key, road, step, sources, number, before, next } = useLoaderData<typeof loader>();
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
      />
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
    </div>
  );
};
