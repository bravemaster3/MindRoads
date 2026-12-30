import { useSyncExternalStore } from "react";

const root = () => document.documentElement;
/** Whether the page is dark now. public/theme.js decides it, and writes it on the page. */
export const useDark = () =>
  useSyncExternalStore(
    (listener) => {
      const watch = new MutationObserver(listener);
      watch.observe(root(), { attributes: true, attributeFilter: ["data-theme"] });
      return () => watch.disconnect();
    },
    () => root().dataset["theme"] === "dark",
    () => false,
  );
