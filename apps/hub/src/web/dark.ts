import { useSyncExternalStore } from "react";

const dark = "(prefers-color-scheme: dark)";
export const useDark = () =>
  useSyncExternalStore(
    (listener) => {
      const query = matchMedia(dark);
      query.addEventListener("change", listener);
      return () => query.removeEventListener("change", listener);
    },
    () => matchMedia(dark).matches,
    () => false,
  );
