import { useEffect, useState } from "react";

const query = window.matchMedia("(prefers-color-scheme: dark)");
const apply = (dark: boolean) => {
  document.documentElement.dataset["theme"] = dark ? "dark" : "light";
};
apply(query.matches);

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
