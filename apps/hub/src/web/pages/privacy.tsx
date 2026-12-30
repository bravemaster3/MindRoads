import { useLoaderData, type LoaderFunctionArgs, type MetaFunction } from "react-router";
import { hub } from "../../server/context.ts";
import { about, localeIn, useT } from "../words.ts";

export const loader = ({ context }: LoaderFunctionArgs) => {
  const {
    CONTACT_NAME: name,
    CONTACT_EMAIL: email,
    MAIL_SERVICE: sender,
  } = context.get(hub).settings;
  return { name, email, sender };
};
export const meta: MetaFunction = ({ matches }) => about(localeIn(matches).t("hub.privacy"));
const FACTS = [
  "reading",
  "account",
  "mail",
  "shared",
  "cookies",
  "address",
  "reports",
  "rights",
] as const;

export default function Privacy() {
  const { t } = useT();
  const contact = useLoaderData<typeof loader>();
  return (
    <div className="hub-page hub-narrow">
      <h1>{t("hub.privacy")}</h1>
      {FACTS.map((f) => (
        <p key={f}>{t(`hub.privacy.${f}`)}</p>
      ))}
      <h2>{t("hub.contact")}</h2>
      <p>
        {contact.name}, <a href={`mailto:${contact.email}`}>{contact.email}</a>
      </p>
      {contact.sender && <p>{t("hub.privacy.sender", { name: contact.sender })}</p>}
    </div>
  );
}
