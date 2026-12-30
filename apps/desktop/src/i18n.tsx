import { APP_NAME, createTranslator, type Translator } from "@mindroads/i18n";
import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";

const Context = createContext<Translator>(createTranslator("en"));
export const useT = () => useContext(Context);

const parameters = new URLSearchParams(location.search);

/** Everything inside speaks with these words, for example in the language of a lesson. */
export const Speaking = ({ words, children }: { words: Translator; children: ReactNode }) => (
  <Context value={words}>{children}</Context>
);

export const I18nProvider = ({ children }: { children: ReactNode }) => {
  const translator = useMemo(
    () => createTranslator(parameters.get("lang") ?? navigator.language),
    [],
  );
  useEffect(() => {
    document.documentElement.lang = translator.locale;
    document.documentElement.dir = parameters.get("dir") === "rtl" ? "rtl" : translator.direction;
    document.title = translator.t("app.title", {
      name: APP_NAME,
      tagline: translator.t("app.tagline"),
    });
  }, [translator]);
  return <Context value={translator}>{children}</Context>;
};
