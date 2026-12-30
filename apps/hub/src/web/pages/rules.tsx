import type { MetaFunction } from "react-router";
import { TextPage } from "../layout.tsx";
import { about, localeIn, useT } from "../words.ts";

export const meta: MetaFunction = ({ matches }) => about(localeIn(matches).t("hub.rules"));
const RULES = ["kind", "own", "honest", "legal", "licence", "action"] as const;

export default function Rules() {
  const { t } = useT();
  const parts = RULES.map((id) => ({
    id,
    title: t(`hub.rules.title.${id}`),
    body: t(`hub.rules.${id}`),
  }));
  return <TextPage title={t("hub.rules")} start={t("hub.rules.start")} parts={parts} cover={3} />;
}
