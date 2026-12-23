import { useEffect, useState, useSyncExternalStore } from "react";

const query = window.matchMedia("(prefers-color-scheme: dark)");
const apply = (dark: boolean) => {
  document.documentElement.dataset["theme"] = dark ? "dark" : "light";
};
apply(query.matches);

const roomy = window.matchMedia("(min-width: 768px)");
export const useWide = () =>
  useSyncExternalStore(
    (listener) => {
      roomy.addEventListener("change", listener);
      return () => roomy.removeEventListener("change", listener);
    },
    () => roomy.matches,
  );

export const useDark = () => {
  const [dark, setDark] = useState(query.matches);
  useEffect(() => {
    const change = () => {
      apply(query.matches);
      setDark(query.matches);
    };
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);
  return dark;
};
