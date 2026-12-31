import { isFinished } from "@mindroads/engine";
import { APP_NAME } from "@mindroads/i18n";
import { useEffect, useMemo, useState } from "react";
import { inDesktopApp } from "../host.ts";
import { useT } from "../i18n.tsx";
import { Lab, isLabPage } from "../lab/Lab.tsx";
import { useDark } from "../theme.ts";
import "./app.css";
import { useAccount, useKeptOnline } from "./account.ts";
import { AccountPage } from "./AccountPage.tsx";
import { AssistantPage } from "./AssistantPage.tsx";
import { ExamPage } from "./ExamPage.tsx";
import { FixesPage } from "./FixesPage.tsx";
import { Home } from "./Home.tsx";
import { useLibrary, type Entry } from "./library.ts";
import { useMaker } from "./maker.ts";
import { ModelsPage } from "./ModelsPage.tsx";
import { NewPage } from "./NewPage.tsx";
import { Queue } from "./Queue.tsx";
import { ProjectPage } from "./ProjectPage.tsx";
import { useProgress } from "./progress.ts";
import { AlonePage, ReviewPage } from "./ReviewPage.tsx";
import { RoadmapPage } from "./RoadmapPage.tsx";
import { StepPage } from "./StepPage.tsx";
import { useExamsOnline } from "./online-exams.ts";
import { useWishRounds } from "./wishes.ts";
import { WishesPage } from "./WishesPage.tsx";
import { useUpdateRounds, useUpdates } from "./updates.ts";
import { UpdatesPage } from "./UpdatesPage.tsx";

const Screen = ({ entries, hash, dark }: { entries: Entry[]; hash: string; dark: boolean }) => {
  const { projects } = useMaker();
  const [, roadId, stepId] = /^#\/road\/(\w+)(?:\/(\w+))?$/.exec(hash) ?? [];
  const project = projects.find((p) => p.id === roadId);
  const more = project !== undefined && !isFinished(project);
  const content = entries.find((e) => e.content.roadmap.id === roadId)?.content;
  const [, aloneIn, stage] = /^#\/road\/(\w+)\/alone\/(\w+)$/.exec(hash) ?? [];
  const alone = entries.find((e) => e.content.roadmap.id === aloneIn)?.content;
  if (alone && stage) return <AlonePage key={stage} content={alone} stage={stage} dark={dark} />;
  const [, examIn, sitting] = /^#\/road\/(\w+)\/exam(?:\/(\w+))?$/.exec(hash) ?? [];
  const examined = examIn ? projects.find((p) => p.id === examIn) : undefined;
  const examContent = entries.find((e) => e.content.roadmap.id === examIn)?.content;
  if (inDesktopApp && examIn && (examined ?? examContent))
    return (
      <ExamPage
        key={`${examIn} ${sitting ?? ""}`}
        roadmap={examIn}
        sitting={sitting}
        project={examined}
        content={examContent}
      />
    );
  const [, checked] = /^#\/road\/(\w+)\/check$/.exec(hash) ?? [];
  const mended = checked ? projects.find((p) => p.id === checked) : undefined;
  if (inDesktopApp && mended) return <FixesPage key={mended.id} project={mended} dark={dark} />;
  const [, commented] = /^#\/road\/(\w+)\/comments$/.exec(hash) ?? [];
  if (inDesktopApp && commented)
    return (
      <WishesPage
        key={commented}
        project={projects.find((p) => p.id === commented)}
        content={entries.find((e) => e.content.roadmap.id === commented)?.content}
      />
    );
  if (hash === "#/review") return <ReviewPage entries={entries} dark={dark} />;
  const step = content && stepId ? content.steps[stepId] : undefined;
  if (content && step)
    return <StepPage key={step.id} content={content} step={step} dark={dark} project={project} />;
  if (project && more) return <ProjectPage key={project.id} project={project} />;
  if (content) return <RoadmapPage content={content} project={project} />;
  if (inDesktopApp && hash.startsWith("#/new"))
    return <NewPage topic={decode(hash.slice("#/new/".length))} />;
  if (inDesktopApp && hash === "#/models") return <ModelsPage />;
  if (inDesktopApp && hash === "#/assistant") return <AssistantPage />;
  if (inDesktopApp && hash === "#/account") return <AccountPage />;
  if (inDesktopApp && hash === "#/updates") return <UpdatesPage />;
  return <Home entries={entries} />;
};

const decode = (text: string) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return "";
  }
};

const Shell = ({ hash }: { hash: string }) => {
  const { t } = useT();
  const dark = useDark();
  const maker = useMaker();
  const learning = useProgress();
  // Read again after a file was opened.
  const files = useLibrary(hash);
  // The project knows more than a file that was saved from it.
  const ready = maker.loaded && learning.loaded;
  const { contents } = maker;
  const entries = useMemo(
    () =>
      files && ready
        ? [
            ...Object.values(contents).map((content) => ({ content, own: true })),
            ...files.filter((f) => !contents[f.content.roadmap.id]),
          ]
        : null,
    [files, ready, contents],
  );
  const { person } = useAccount();
  useKeptOnline(entries, maker.running);
  useExamsOnline(entries);
  useWishRounds();
  useUpdateRounds();
  const renewed = useUpdates().stage === "ready";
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
        {inDesktopApp && entries && <Queue entries={entries} />}
        {renewed && (
          <a href="#/updates" className="mr-queue-open mr-renewed">
            {t("update.open")}
          </a>
        )}
        {inDesktopApp && (
          <a href="#/models" className="mr-plain">
            {t("models.title")}
          </a>
        )}
        {inDesktopApp && (
          <a href="#/account" className="mr-plain">
            {t(person ? "account.title" : "account.in")}
          </a>
        )}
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
