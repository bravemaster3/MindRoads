import { useLoaderData, type LoaderFunctionArgs, type MetaFunction } from "react-router";
import { hub } from "../../server/context.ts";
import { keptOf } from "../../server/kept.ts";
import { sharedBy } from "../../server/sharing.ts";
import { CardOf, Cards } from "../cards.tsx";
import { Empty } from "../layout.tsx";
import { signedIn } from "../server.ts";
import { about, localeIn, useT } from "../words.ts";

export const loader = async (asked: LoaderFunctionArgs) => {
  const { profile } = await signedIn(asked);
  const { db } = asked.context.get(hub);
  const [kept, shared] = await Promise.all([keptOf(db, profile.id), sharedBy(db, profile.id)]);
  return { kept, shared };
};
export const meta: MetaFunction = ({ matches }) => about(localeIn(matches).t("hub.mine"));

export default function Mine() {
  const { t } = useT();
  const { kept, shared } = useLoaderData<typeof loader>();
  return (
    <div className="hub-page">
      <h1>{t("hub.mine")}</h1>
      <p className="hub-intro">{t("hub.mineNote")}</p>
      <h2>{t("hub.mineKept")}</h2>
      {kept.length > 0 ? (
        <ul className="hub-cards">
          {kept.map((k) => (
            <CardOf key={k.key} card={k} to={`/kept/${k.key}`}>
              {t(k.shared ? "hub.mineShared" : k.open ? "hub.who.link" : "hub.who.me")}
            </CardOf>
          ))}
        </ul>
      ) : (
        <Empty title={t("hub.mineNone")}>{t("hub.mineHow")}</Empty>
      )}
      {shared.length > 0 && <h2>{t("hub.mineShared")}</h2>}
      {shared.length > 0 && <Cards cards={shared} />}
    </div>
  );
}
