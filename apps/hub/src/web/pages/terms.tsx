import { Link, useLoaderData, type LoaderFunctionArgs, type MetaFunction } from "react-router";
import { hub } from "../../server/context.ts";
import { Contact, TextPage } from "../layout.tsx";
import { about, localeIn, useT } from "../words.ts";

/** Change it together with the text. */
const SINCE = "2026-12-30";

export const loader = ({ context }: LoaderFunctionArgs) => {
  const { CONTACT_NAME: name, CONTACT_EMAIL: email, HUB_URL } = context.get(hub).settings;
  return { name, email, site: new URL(HUB_URL).host };
};
export const meta: MetaFunction = ({ matches }) => about(localeIn(matches).t("hub.terms"));
const PARTS = [
  "free",
  "account",
  "yours",
  "rules",
  "check",
  "as",
  "remove",
  "end",
  "change",
] as const;

export default function Terms() {
  const { t, locale } = useT();
  const { name, email, site } = useLoaderData<typeof loader>();
  const date = new Date(SINCE).toLocaleDateString(locale, { dateStyle: "long", timeZone: "UTC" });
  const parts = PARTS.map((id) => ({
    id,
    title: t(`hub.terms.title.${id}`),
    body: (
      <>
        {t(`hub.terms.${id}`)} {id === "rules" && <Link to="/rules">{t("hub.rules")}</Link>}
        {id === "change" && t("hub.terms.date", { date })}
      </>
    ),
  }));
  return (
    <TextPage title={t("hub.terms")} start={t("hub.terms.start", { site })} parts={parts} cover={5}>
      <Contact name={name} email={email} />
    </TextPage>
  );
}
