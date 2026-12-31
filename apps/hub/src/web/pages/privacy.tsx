import { useLoaderData, type LoaderFunctionArgs, type MetaFunction } from "react-router";
import { hub } from "../../server/context.ts";
import { Contact, TextPage } from "../layout.tsx";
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
  "words",
  "account",
  "mail",
  "kept",
  "shared",
  "wishes",
  "cookies",
  "address",
  "reports",
  "rights",
] as const;

export default function Privacy() {
  const { t } = useT();
  const { name, email, sender } = useLoaderData<typeof loader>();
  const parts = FACTS.map((id) => ({
    id,
    title: t(`hub.privacy.title.${id}`),
    body: t(`hub.privacy.${id}`),
  }));
  return (
    <TextPage title={t("hub.privacy")} start={t("hub.privacy.start")} parts={parts} cover={6}>
      <Contact name={name} email={email}>
        {sender && <p>{t("hub.privacy.sender", { name: sender })}</p>}
      </Contact>
    </TextPage>
  );
}
