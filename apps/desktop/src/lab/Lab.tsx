import { APP_NAME, type MessageKey } from "@mindroads/i18n";
import { useEffect, useState, type ComponentType } from "react";
import { useT } from "../i18n.tsx";
import { useDark } from "../theme.ts";
import { DesignLab } from "./DesignLab.tsx";
import { JobLab } from "./JobLab.tsx";
import { MapLab } from "./MapLab.tsx";
import { VisualLab } from "./VisualLab.tsx";
import { WriterLab } from "./WriterLab.tsx";

const pages: [string, MessageKey, ComponentType<{ dark: boolean }>][] = [
  ["map", "lab.nav.map", MapLab],
  ["visuals", "lab.nav.visuals", VisualLab],
  ["writer", "lab.nav.writer", WriterLab],
  ["job", "lab.nav.job", JobLab],
  ["design", "lab.nav.design", DesignLab],
];
const current = () => pages.find(([id]) => `#${id}` === location.hash) ?? pages[0]!;

export const isLabPage = (hash: string) => pages.some(([id]) => `#${id}` === hash);

/** Checks for developers, apart from the learner's screens. */
export const Lab = () => {
  const { t } = useT();
  const dark = useDark();
  const [[id, , Page], setPage] = useState(current);
  useEffect(() => {
    const change = () => setPage(current());
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  return (
    <div className="mx-auto max-w-[1536px] px-4 py-6 md:px-8">
      <header className="mb-6">
        <a href="#/" className="font-semibold text-[color:var(--mr-ink)]">
          {t("lab.back", { name: APP_NAME })}
        </a>
        <h1 className="mt-2 mb-1 text-[length:var(--mr-text-title)] leading-tight font-bold">
          {t("lab.title")}
        </h1>
        <p className="m-0 max-w-[68ch] text-[color:var(--mr-ink-soft)]">{t("lab.intro")}</p>
        <nav aria-label={t("lab.nav")} className="mt-4 flex flex-wrap gap-2">
          {pages.map(([key, label]) => (
            <a
              key={key}
              href={`#${key}`}
              aria-current={key === id ? "page" : undefined}
              className="inline-flex min-h-11 items-center border-b-4 border-transparent px-3 text-[color:var(--mr-ink)] no-underline aria-[current=page]:border-[color:var(--mr-accent)] aria-[current=page]:font-bold"
            >
              {t(label)}
            </a>
          ))}
        </nav>
      </header>
      <main>
        <Page dark={dark} />
      </main>
    </div>
  );
};

export const Heading = ({ children }: { children: string }) => (
  <h2 className="mt-0 mb-4 text-[length:var(--mr-text-large)] font-bold">{children}</h2>
);
