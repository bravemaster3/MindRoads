import { APP_NAME, createTranslator, type MessageKey } from "@mindroads/i18n";
import { useMemo } from "react";
import { useRouteLoaderData, type MetaDescriptor } from "react-router";
import type { loader } from "./root.tsx";

export const useT = () => {
  const locale = useRouteLoaderData<typeof loader>("root")?.locale ?? "en";
  return useMemo(() => createTranslator(locale), [locale]);
};
/** Name and description of a page, also for the preview when its address is shared. */
export const about = (title: string, summary?: string): MetaDescriptor[] => [
  { title: `${title} · ${APP_NAME}` },
  { property: "og:title", content: title },
  { property: "og:site_name", content: APP_NAME },
  ...(summary
    ? [
        { name: "description", content: summary },
        { property: "og:description", content: summary },
      ]
    : []),
];
export const localeIn = (matches: readonly unknown[]) => {
  const root = matches[0] as { loaderData?: { locale?: string } } | undefined;
  return createTranslator(root?.loaderData?.locale ?? "en");
};
export const levelKey = (level: "starter" | "intermediate" | "advanced"): MessageKey =>
  `hub.level.${level}`;
