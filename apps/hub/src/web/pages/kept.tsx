import { Stations } from "@mindroads/ui";
import {
  Form,
  Link,
  data,
  redirect,
  useActionData,
  useLoaderData,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from "react-router";
import { hub } from "../../server/context.ts";
import { countOf, examsOf } from "../../server/exams.ts";
import { dropKept, openLink, readKept } from "../../server/kept.ts";
import { ShareError } from "../../server/sharing.ts";
import { WHOLE, wishesAt } from "../../server/wishes.ts";
import { Facts, coverOf } from "../cards.tsx";
import { Wishes } from "../lesson-more.tsx";
import { RoadMap, outlineOf } from "../map.tsx";
import { useDone } from "../progress.ts";
import { personOf, signedIn, textOf } from "../server.ts";
import { actOnWish } from "../wish-action.ts";
import { about, useT } from "../words.ts";

/** A roadmap that somebody keeps online: for themselves, or for whoever has the link. */
export const loader = async (asked: LoaderFunctionArgs) => {
  const parts = asked.context.get(hub);
  const person = await personOf(asked);
  const key = asked.params["key"]!;
  const found = await readKept(parts.db, key, person?.profile.id ?? null);
  if (!found) throw data(null, { status: 404 }) as unknown as Error;
  const { content, mine, open } = found;
  const { owner } = found;
  const viewer = person?.profile.id ?? null;
  const [exams, wishes] = await Promise.all([
    examsOf(parts.db, { owner, roadmap: content.roadmap.id, shared: false }),
    wishesAt(parts.db, owner, content.roadmap.id, WHOLE, viewer),
  ]);
  const { stages, links, outcomes, title, summary, language, id, level } = content.roadmap;
  return {
    key,
    mine,
    open,
    link: `${parts.settings.HUB_URL}/kept/${key}`,
    card: {
      id,
      title,
      summary,
      language,
      level,
      hours: content.roadmap.estimatedHours,
      steps: Object.keys(content.steps).length,
    },
    road: { stages, links, outcomes, language },
    steps: outlineOf(content.steps),
    exams: countOf(exams),
    wishes,
    me: person && { name: person.profile.name },
  };
};
export const action = async (asked: ActionFunctionArgs) => {
  const { profile } = await signedIn(asked);
  const { db } = asked.context.get(hub);
  const key = asked.params["key"]!;
  const form = await asked.request.formData();
  const act = textOf(form, "do");
  if (act.startsWith("wish")) {
    const found = await readKept(db, key, profile.id);
    if (!found) throw data(null, { status: 404 }) as unknown as Error;
    try {
      await actOnWish(asked, form, profile, {
        keeper: found.owner,
        roadmap: found.content.roadmap.id,
        step: WHOLE,
        path: `/kept/${key}`,
      });
      return { problem: null };
    } catch (error) {
      if (error instanceof ShareError) return data({ problem: error.problem }, { status: 400 });
      throw error;
    }
  }
  if (act === "remove") {
    await dropKept(db, profile.id, key);
    return redirect("/mine");
  }
  const now = await openLink(db, profile.id, key, act === "open");
  if (!now) throw data(null, { status: 404 }) as unknown as Error;
  return redirect(`/kept/${now}`);
};
export const meta: MetaFunction<typeof loader> = ({ loaderData }) => [
  ...(loaderData ? about(loaderData.card.title) : []),
  // Not for search engines, also when somebody puts the link on a page.
  { name: "robots", content: "noindex" },
];

export default function Kept() {
  const { t, locale } = useT();
  const { key, mine, open, link, card, road, steps, exams, wishes, me } =
    useLoaderData<typeof loader>();
  const problem = useActionData<typeof action>()?.problem;
  const done = useDone(card.id);
  const order = road.stages.flatMap((s) => s.stepIds);
  const next = order.find((id) => !done.includes(id));
  const to = (id: string) => `/kept/${key}/${id}`;
  return (
    <div className="hub-page">
      <header className="hub-head" style={coverOf(card.id)} lang={card.language}>
        <div className="hub-head-art">
          <Stations
            id={card.id}
            count={order.length}
            done={order.filter((id) => done.includes(id)).length}
          />
        </div>
        <h1>{card.title}</h1>
        <p>{card.summary}</p>
        <div lang={locale}>
          <Facts card={card} />
        </div>
        {next && (
          <Link className="hub-go" to={to(next)} lang={locale}>
            {t(done.length ? "road.continue" : "road.start", { title: steps[next]!.title })}
          </Link>
        )}
      </header>
      {mine ? (
        <section className="hub-panel hub-who">
          <h2>{t(open ? "hub.who.link" : "hub.who.me")}</h2>
          <p>{t(open ? "hub.who.linkNote" : "hub.who.meNote")}</p>
          {open && (
            <label className="hub-link">
              {t("hub.who.address")}
              <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
            </label>
          )}
          <Form method="post" className="hub-buttons">
            <button
              className="mr-button"
              data-kind={open ? "secondary" : "primary"}
              name="do"
              value={open ? "close" : "open"}
            >
              {t(open ? "hub.who.close" : "hub.who.open")}
            </button>
            <Link className="hub-button" to={`/share?kept=${key}`}>
              {t("hub.who.all")}
            </Link>
            <a className="hub-button" href={`/kept/${key}/file`} download>
              {t("hub.toFile")}
            </a>
          </Form>
        </section>
      ) : (
        <p className="hub-note">{t("hub.who.guest")}</p>
      )}
      <RoadMap road={road} steps={steps} done={done} to={to} />
      {exams > 0 && (
        <section className="hub-panel">
          <h2>{t("hub.exams")}</h2>
          <p>{t("hub.exams.have", { count: exams })}</p>
          <Link className="mr-button" data-kind="primary" to={`/kept/${key}/exams`}>
            {t("hub.exams.open")}
          </Link>
        </section>
      )}
      {road.outcomes.length > 0 && (
        <section className="hub-panel">
          <h2>{t("road.outcomes")}</h2>
          <ul className="hub-ticks" lang={road.language}>
            {road.outcomes.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </section>
      )}
      <Wishes
        whole
        wishes={wishes}
        me={me !== null}
        keeps={mine}
        named={Boolean(me?.name)}
        problem={problem ? t(`hub.problem.${problem}`) : null}
      />
      {mine && (
        <details>
          <summary>{t("hub.keptRemove")}</summary>
          <p>{t("hub.keptRemoveNote")}</p>
          <Form method="post">
            <button className="mr-button" data-kind="secondary" name="do" value="remove">
              {t("hub.keptRemove")}
            </button>
          </Form>
        </details>
      )}
    </div>
  );
}
