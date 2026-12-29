import type { MetaFunction } from "react-router";
import { about, localeIn, useT } from "../words.ts";

export const meta: MetaFunction = ({ matches }) => about(localeIn(matches).t("hub.rules"));
const RULES = ["kind", "own", "honest", "legal", "licence", "action"] as const;

export default function Rules() {
  const { t } = useT();
  return (
    <div className="hub-page hub-narrow">
      <h1>{t("hub.rules")}</h1>
      <ul>
        {RULES.map((r) => (
          <li key={r}>{t(`hub.rules.${r}`)}</li>
        ))}
      </ul>
    </div>
  );
}
