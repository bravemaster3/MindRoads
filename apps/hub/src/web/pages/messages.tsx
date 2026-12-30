import { Link, useLoaderData, type LoaderFunctionArgs, type MetaFunction } from "react-router";
import { hub } from "../../server/context.ts";
import { lineOf, markRead, noticesOf } from "../../server/notices.ts";
import { Empty } from "../layout.tsx";
import { signedIn } from "../server.ts";
import { about, localeIn, useT } from "../words.ts";

export const loader = async (asked: LoaderFunctionArgs) => {
  const { profile } = await signedIn(asked);
  const { db } = asked.context.get(hub);
  const notices = await noticesOf(db, profile.id);
  await markRead(db, profile.id);
  const { t } = localeIn([{ loaderData: { locale: profile.locale } }]);
  return { notices: notices.map((n) => ({ ...n, line: lineOf(t, n) })) };
};
export const meta: MetaFunction = ({ matches }) => about(localeIn(matches).t("hub.news"));

export default function Messages() {
  const { t, locale } = useT();
  const { notices } = useLoaderData<typeof loader>();
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  return (
    <div className="hub-page hub-narrow">
      <h1>{t("hub.news")}</h1>
      {notices.length === 0 && <Empty>{t("hub.newsNone")}</Empty>}
      <ul className="hub-notices">
        {notices.map((n) => (
          <li key={n.id} data-new={!n.read}>
            {n.path ? <Link to={n.path}>{n.line}</Link> : <strong>{n.line}</strong>}
            {n.body && <p className="hub-said">{n.body}</p>}
            <small>
              {date.format(new Date(n.date))}
              {!n.read && ` · ${t("hub.newsNew")}`}
            </small>
          </li>
        ))}
      </ul>
    </div>
  );
}
