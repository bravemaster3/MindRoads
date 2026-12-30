import { Link, useLoaderData, type LoaderFunctionArgs, type MetaFunction } from "react-router";
import { hub } from "../../server/context.ts";
import { about, localeIn, useT } from "../words.ts";

/** Change it together with the text. */
const SINCE = "2026-12-30";

export const loader = ({ context }: LoaderFunctionArgs) => {
  const { CONTACT_NAME: name, CONTACT_EMAIL: email, HUB_URL } = context.get(hub).settings;
  return { name, email, site: new URL(HUB_URL).host };
};
export const meta: MetaFunction = ({ matches }) => about(localeIn(matches).t("hub.terms"));
const BEFORE = ["free", "account", "yours"] as const;
const AFTER = ["check", "as", "remove", "end", "change"] as const;

export default function Terms() {
  const { t, locale } = useT();
  const { name, email, site } = useLoaderData<typeof loader>();
  const date = new Date(SINCE).toLocaleDateString(locale, { dateStyle: "long", timeZone: "UTC" });
  return (
    <div className="hub-page hub-narrow">
      <h1>{t("hub.terms")}</h1>
      <p>{t("hub.terms.start", { site })}</p>
      <ul>
        {BEFORE.map((x) => (
          <li key={x}>{t(`hub.terms.${x}`)}</li>
        ))}
        <li>
          {t("hub.terms.rules")} <Link to="/rules">{t("hub.rules")}</Link>
        </li>
        {AFTER.map((x) => (
          <li key={x}>{t(`hub.terms.${x}`)}</li>
        ))}
      </ul>
      <p>{t("hub.terms.date", { date })}</p>
      <h2>{t("hub.contact")}</h2>
      <p>
        {name}, <a href={`mailto:${email}`}>{email}</a>
      </p>
    </div>
  );
}
