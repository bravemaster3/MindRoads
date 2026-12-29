import {
  Form,
  Link,
  data,
  useActionData,
  useLoaderData,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from "react-router";
import { hub } from "../../server/context.ts";
import { decide, openReports, putBack, removed, tellNews } from "../../server/moderate.ts";
import { signedIn, textOf } from "../server.ts";
import { about, localeIn, useT } from "../words.ts";

/** For everybody else this page does not exist. */
const moderator = async (asked: Pick<LoaderFunctionArgs, "request" | "context">) => {
  const person = await signedIn(asked);
  if (!person.moderates) throw data(null, { status: 404 }) as unknown as Error;
  return person;
};
export const loader = async (asked: LoaderFunctionArgs) => {
  await moderator(asked);
  const { db } = asked.context.get(hub);
  const [reports, gone] = await Promise.all([openReports(db), removed(db)]);
  return { reports, gone };
};
export const action = async (asked: ActionFunctionArgs) => {
  const { profile } = await moderator(asked);
  const { db, post, settings } = asked.context.get(hub);
  const form = await asked.request.formData();
  const act = textOf(form, "do");
  if (act === "back") await putBack(db, textOf(form, "road"));
  if (act === "news") {
    const words = textOf(form, "words").slice(0, 5000);
    return { sent: words ? await tellNews(db, words) : 0 };
  }
  if (act === "keep" || act === "remove") {
    const done = await decide(db, profile.id, textOf(form, "report"), {
      remove: act === "remove",
      words: textOf(form, "words"),
    });
    if (done?.email && post) {
      const { t } = localeIn([]);
      const title = textOf(form, "title").slice(0, 200);
      await post({
        to: done.email,
        subject: t("hub.mail.decision"),
        text: done.removed
          ? t("hub.mail.decisionRemoved", { title })
          : t("hub.mail.decisionKept", { title, email: settings.CONTACT_EMAIL }),
      }).catch((error: unknown) => console.error("the decision could not be sent:", error));
    }
  }
  return { sent: null };
};
export const meta: MetaFunction = ({ matches }) => about(localeIn(matches).t("hub.moderate"));

export default function Moderate() {
  const { t } = useT();
  const { reports, gone } = useLoaderData<typeof loader>();
  const sent = useActionData<typeof action>()?.sent ?? null;
  return (
    <div className="hub-page hub-narrow">
      <h1>{t("hub.moderate")}</h1>
      {reports.length === 0 && <p>{t("hub.moderateNone")}</p>}
      {reports.map((r) => (
        <Form method="post" key={r.id} className="hub-form hub-change">
          <h2>{t(`hub.reason.${r.reason}`)}</h2>
          <p>
            <Link to={r.commentPath ?? `/road/${r.roadmap}`}>{r.title}</Link>
          </p>
          {r.comment !== null && (
            <p className="hub-said">{t("hub.moderateComment", { words: r.comment })}</p>
          )}
          <p className="hub-said">{r.details}</p>
          <input type="hidden" name="report" value={r.id} />
          <input type="hidden" name="title" value={r.title} />
          <label>
            {t("hub.moderateWords")}
            <textarea name="words" rows={2} maxLength={2000} />
          </label>
          <div className="hub-buttons">
            <button className="mr-button" data-kind="secondary" name="do" value="keep">
              {t("hub.moderateKeep")}
            </button>
            <button className="mr-button" data-kind="secondary" name="do" value="remove">
              {t("hub.moderateRemove")}
            </button>
          </div>
        </Form>
      ))}
      {gone.length > 0 && <h2>{t("hub.moderateRemoved")}</h2>}
      {gone.map((r) => (
        <Form method="post" key={r.id} className="hub-form hub-change">
          <h3>{r.title}</h3>
          <p className="hub-said">{t("hub.why", { reason: r.reason })}</p>
          {r.objection && (
            <p className="hub-said">{t("hub.moderateObjection", { words: r.objection })}</p>
          )}
          <input type="hidden" name="road" value={r.id} />
          <button className="mr-button" data-kind="secondary" name="do" value="back">
            {t("hub.moderateBack")}
          </button>
        </Form>
      ))}
      <h2>{t("hub.moderateNews")}</h2>
      {sent !== null && <p role="status">{t("hub.moderateNewsSent", { count: sent })}</p>}
      <Form method="post" className="hub-form" key={`news-${sent}`}>
        <label htmlFor="news">{t("hub.news")}</label>
        <textarea id="news" name="words" rows={5} maxLength={5000} required />
        <button className="mr-button" data-kind="secondary" name="do" value="news">
          {t("hub.send")}
        </button>
      </Form>
    </div>
  );
}
