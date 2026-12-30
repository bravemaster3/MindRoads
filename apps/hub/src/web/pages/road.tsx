import { createTranslator } from "@mindroads/i18n";
import { SkillMap, type SkillStage } from "@mindroads/renderers";
import { Stations } from "@mindroads/ui";
import { useMemo } from "react";
import {
  Form,
  Link,
  data,
  redirect,
  useActionData,
  useLoaderData,
  useNavigate,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from "react-router";
import { hub } from "../../server/context.ts";
import { authorsOf, copy, suggestionsOf } from "../../server/improve.ts";
import { ShareError, read, withdraw } from "../../server/sharing.ts";
import { goAlong, isAlong, questionCounts } from "../../server/talk.ts";
import { Facts, coverOf } from "../cards.tsx";
import { useDone } from "../progress.ts";
import { localeOf, named, personOf, signedIn, textOf } from "../server.ts";
import { about, useT } from "../words.ts";

/** The number of an earlier version, from ?version=2. */
export const versionIn = (request: Request) => {
  const asked = new URL(request.url).searchParams.get("version");
  if (asked === null) return undefined;
  return /^\d{1,6}$/.test(asked) ? Number(asked) : -1;
};
const gone = () => data(null, { status: 404 }) as unknown as Error;

export const loader = async (asked: LoaderFunctionArgs) => {
  const [found, person] = await Promise.all([
    read(asked.context.get(hub), asked.params["id"]!, versionIn(asked.request)),
    personOf(asked),
  ]);
  if (!found) throw gone();
  const { card, versions, content, shown, keeperId, origin, companions } = found;
  const parts = asked.context.get(hub);
  const [authors, suggestions, questions, along] = await Promise.all([
    authorsOf(parts, card.id),
    suggestionsOf(parts, card.id),
    questionCounts(parts.db, card.id),
    person ? isAlong(parts.db, person.profile.id, card.id) : false,
  ]);
  const { stages, links, outcomes, assumedKnowledge, title, summary, language } = content.roadmap;
  return {
    card,
    versions,
    shown,
    origin,
    companions,
    authors,
    suggestions,
    questions,
    along,
    sources: Object.values(content.sources).map(({ id, title, url, publisher }) => ({
      id,
      title,
      url,
      publisher,
    })),
    me: person && { name: person.profile.name },
    mine: person?.profile.id === keeperId,
    road: { stages, links, outcomes, assumedKnowledge, title, summary, language },
    // Only the outline. The lessons come one at a time.
    steps: Object.fromEntries(
      Object.values(content.steps).map(({ id, title, minutes, topics = [] }) => [
        id,
        { title, minutes, topics },
      ]),
    ),
  };
};
export const action = async (asked: ActionFunctionArgs) => {
  const { profile } = await signedIn(asked);
  const parts = asked.context.get(hub);
  const id = asked.params["id"]!;
  const form = await asked.request.formData();
  const found = await read(parts, id);
  if (!found) throw gone();
  switch (textOf(form, "do")) {
    case "along":
    case "alongStop":
      await goAlong(parts.db, profile.id, id, textOf(form, "do") === "along");
      return { problem: null };
    case "copy":
      try {
        const { t } = createTranslator(localeOf(asked.request));
        const said = t("hub.copyMessage", { title: found.card.title });
        const made = await copy(parts, await named(asked, profile, form), id, said);
        return redirect(`/road/${made.id}`);
      } catch (error) {
        if (error instanceof ShareError) return data({ problem: error.problem }, { status: 400 });
        throw error;
      }
    case "takeDown":
      if (!(await withdraw(parts.db, profile.id, id))) throw gone();
      return redirect("/account");
    default:
      return { problem: null };
  }
};
export const meta: MetaFunction<typeof loader> = ({ loaderData }) =>
  loaderData ? about(loaderData.road.title, loaderData.road.summary) : [];

export default function Road() {
  const { t, locale } = useT();
  const navigate = useNavigate();
  const { card, versions, shown, mine, road, steps, origin, companions, ...more } =
    useLoaderData<typeof loader>();
  const { authors, suggestions, questions, along, me, sources } = more;
  const problem = useActionData<typeof action>()?.problem;
  const done = useDone(card.id);
  const order = useMemo(() => road.stages.flatMap((s) => s.stepIds), [road]);
  const next = order.find((id) => !done.includes(id));
  const at = shown === card.version ? "" : `?version=${shown}`;
  const to = (id: string) => `/road/${card.id}/${id}${at}`;
  const stages = useMemo(
    (): SkillStage[] =>
      road.stages.map((stage) => ({
        id: stage.id,
        title: stage.title,
        steps: stage.stepIds.map((id) => {
          const step = steps[id]!;
          const state = done.includes(id) ? "done" : id === next ? "next" : "todo";
          return {
            id,
            title: step.title,
            number: order.indexOf(id) + 1,
            note: [
              t("step.minutes", { count: step.minutes }),
              ...(questions[id] ? [t("hub.questions", { count: questions[id] })] : []),
            ].join(" "),
            state,
            stateLabel: t(`lab.map.${state}`),
            topics: step.topics,
          };
        }),
      })),
    [road, steps, done, next, order, questions, t],
  );
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  return (
    <div className="hub-page">
      <header className="hub-head" style={coverOf(card.id)} lang={road.language}>
        <div className="hub-head-art">
          <Stations
            id={card.id}
            count={order.length}
            done={order.filter((id) => done.includes(id)).length}
          />
        </div>
        <h1>{road.title}</h1>
        <p>{road.summary}</p>
        <div lang={locale}>
          <Facts card={card} />
        </div>
        {done.length > 0 && (
          <p lang={locale}>
            {t("hub.finished", {
              done: order.length - order.filter((id) => !done.includes(id)).length,
              total: order.length,
            })}
          </p>
        )}
        {!next && <p lang={locale}>{t("hub.finishedAll")}</p>}
        {next && (
          <Link className="hub-go" to={to(next)} lang={locale}>
            {t(done.length ? "road.continue" : "road.start", { title: steps[next]!.title })}
          </Link>
        )}
      </header>
      {at && (
        <p className="hub-note">
          {t("hub.earlier", { number: shown })}{" "}
          <Link to={`/road/${card.id}`}>{t("hub.toNewest")}</Link>
        </p>
      )}
      <p className="hub-facts">
        {t("hub.keptBy", { name: card.keeper ?? t("hub.nobody") })} · {t("hub.unchecked")}
      </p>
      {authors.length > 1 && (
        <p className="hub-facts">{t("hub.authors", { names: authors.join(", ") })}</p>
      )}
      {origin && (
        <p className="hub-facts">
          {t("hub.origin")} <Link to={`/road/${origin.id}`}>{origin.title}</Link>
        </p>
      )}
      <section className="hub-note hub-along">
        <p>{t("hub.companions", { count: companions })}</p>
        <Form method="post" preventScrollReset>
          <button
            className="mr-button"
            data-kind={along ? "quiet" : "primary"}
            name="do"
            value={along ? "alongStop" : "along"}
          >
            {t(along ? "hub.alongStop" : "hub.along")}
          </button>
        </Form>
        <small>{t("hub.alongNote")}</small>
      </section>
      <div lang={road.language}>
        <SkillMap
          stages={stages}
          links={road.links}
          label={t("road.map")}
          onOpen={(id) => void navigate(to(id))}
        />
      </div>
      <div className="hub-panels">
        <div>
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

          <details className="hub-panel">
            <summary>{t("hub.asList")}</summary>
            <ol className="hub-list" lang={road.language}>
              {order.map((id) => (
                <li key={id}>
                  <Link to={to(id)}>{steps[id]!.title}</Link>
                </li>
              ))}
            </ol>
          </details>
          {sources.length > 0 && (
            <details className="hub-panel">
              <summary>{t("hub.sources", { count: sources.length })}</summary>
              <ul className="hub-list">
                {sources.map((s) => (
                  <li key={s.id}>
                    <a href={s.url} rel="noreferrer nofollow ugc" target="_blank">
                      {s.title}
                    </a>
                    {s.publisher && <small> {s.publisher}</small>}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
        <div>
          <section className="hub-panel">
            <h2>{t("hub.suggestions")}</h2>
            {suggestions.length === 0 && <p>{t("hub.suggestionsNone")}</p>}
            <ul>
              {suggestions.map((s) => (
                <li key={s.id}>
                  <Link to={`/road/${card.id}/suggestions/${s.id}`}>{s.message}</Link>{" "}
                  <small>
                    {t("hub.by", { name: s.author ?? t("hub.nobody") })},{" "}
                    {t(`hub.state.${s.state}`)}
                  </small>
                </li>
              ))}
            </ul>
            <p className="hub-row hub-start">
              <Link to={`/road/${card.id}/suggest`}>{t("hub.suggest")}</Link>
              <a href={`/road/${card.id}/file${at}`} download>
                {t("hub.toFile")}
              </a>
            </p>
            {problem && (
              <p role="alert" className="hub-note">
                {t(`hub.problem.${problem}`)}
              </p>
            )}
            <details>
              <summary>{t("hub.copy")}</summary>
              <p>{t("hub.copyNote")}</p>
              <Form method="post" className="hub-form">
                {me && !me.name && (
                  <label>
                    {t("hub.name")}
                    <input name="name" minLength={2} maxLength={60} required />
                  </label>
                )}
                <button className="mr-button" data-kind="secondary" name="do" value="copy">
                  {t("hub.copy")}
                </button>
              </Form>
            </details>
          </section>
          <section className="hub-panel">
            <h2>{t("hub.versions")}</h2>
            <ol className="hub-versions" reversed>
              {versions.map((v) => (
                <li key={v.number}>
                  <Link
                    to={v.number === card.version ? `/road/${card.id}` : `?version=${v.number}`}
                  >
                    {t("hub.version", { number: v.number })}
                  </Link>{" "}
                  {v.message}
                  <small>
                    {" "}
                    {v.author ?? t("hub.nobody")}, {date.format(new Date(v.date))}
                  </small>{" "}
                  {v.number > 1 && (
                    <Link to={`/road/${card.id}/changes?from=${v.number - 1}&to=${v.number}`}>
                      {t("hub.changed")}
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
      <p className="hub-facts">
        {t("hub.licence")} <Link to={`/road/${card.id}/report`}>{t("hub.report")}</Link>
      </p>
      {mine && (
        <details>
          <summary>{t("hub.takeDown")}</summary>
          <p>{t("hub.takeDownNote")}</p>
          <Form method="post">
            <button className="mr-button" data-kind="secondary" name="do" value="takeDown">
              {t("hub.takeDownNow")}
            </button>
          </Form>
        </details>
      )}
    </div>
  );
}
