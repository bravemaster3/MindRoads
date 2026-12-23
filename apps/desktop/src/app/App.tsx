import { APP_NAME } from "@mindroads/i18n";
import { useEffect, useState } from "react";
import { useT } from "../i18n.tsx";
import { Lab, isLabPage } from "../lab/Lab.tsx";
import { useDark } from "../theme.ts";
import "./app.css";
import { Home } from "./Home.tsx";
import { useLibrary, type Entry } from "./library.ts";
import { RoadmapPage } from "./RoadmapPage.tsx";
import { StepPage } from "./StepPage.tsx";

const Screen = ({ entries, hash, dark }: { entries: Entry[]; hash: string; dark: boolean }) => {
  const [, roadId, stepId] = /^#\/road\/(\w+)(?:\/(\w+))?$/.exec(hash) ?? [];
  const content = entries.find((e) => e.content.roadmap.id === roadId)?.content;
  const step = content && stepId ? content.steps[stepId] : undefined;
  if (content && step) return <StepPage key={step.id} content={content} step={step} dark={dark} />;
  if (content) return <RoadmapPage content={content} />;
  return <Home entries={entries} />;
};

const Shell = ({ hash }: { hash: string }) => {
  const { t } = useT();
  const dark = useDark();
  // Read again after a file was opened.
  const entries = useLibrary(hash);
  return (
    <>
      <header className="mr-top">
        <a href="#/" className="mr-brand">
          <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
            <path
              d="M4 23V11l7-5 8 12 7-5v10"
              fill="none"
              stroke="var(--mr-accent)"
              strokeWidth="5"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <circle
              cx="19"
              cy="18"
              r="4"
              fill="var(--mr-sun)"
              stroke="var(--mr-ink)"
              strokeWidth="2"
            />
          </svg>
          {APP_NAME}
        </a>
        <a href="#map" className="mr-plain">
          {t("app.checks")}
        </a>
      </header>
      {entries && <Screen entries={entries} hash={hash} dark={dark} />}
    </>
  );
};

export const App = () => {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const change = () => {
      setHash(location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  return isLabPage(hash) ? <Lab /> : <Shell hash={hash} />;
};
