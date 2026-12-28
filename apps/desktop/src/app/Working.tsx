import type { Job } from "@mindroads/engine";
import { useEffect, useState } from "react";
import { useT } from "../i18n.tsx";
import { usePulse } from "./maker.ts";

/** What the model does with what the learner gave, or nothing when it does something else. */
export const givenWords = (t: ReturnType<typeof useT>["t"], job: Job | null): string | null =>
  job?.kind === "gather"
    ? t("make.gather")
    : job?.kind === "digest"
      ? job.parts > 1
        ? t("make.digestPart", { number: job.part + 1, total: job.parts })
        : t("make.digest")
      : null;

const PLANNING = ["scope", "search", "stages", "steps"] as const;
const WRITING = ["write", "check", "draw"] as const;

/**
 * Shows that something really happens: the words are counted as the model writes them. The time
 * alone would also run while everything stands still.
 */
export const Working = ({ job }: { job: Job }) => {
  const { t, locale } = useT();
  const { since, words, loading } = usePulse();
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(performance.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const phases = ["extend", "digest", "gather", "replan", "example"].includes(job.kind)
    ? []
    : PLANNING.some((p) => p === job.kind)
      ? PLANNING
      : WRITING;
  const kind = job.kind === "improve" ? "write" : job.kind;
  const at = phases.findIndex((p) => p === kind);
  const seconds = Math.max(0, Math.floor((now - since) / 1000));
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <div className="mr-working">
      {phases.length > 0 && (
        <ol>
          {phases.map((phase, i) => (
            <li
              key={phase}
              data-state={i < at ? "done" : i === at ? "now" : "later"}
              aria-current={i === at ? "step" : undefined}
            >
              {t(`work.${phase}`)}
            </li>
          ))}
        </ol>
      )}
      <p>
        <span className="mr-time">{time}</span>{" "}
        {loading
          ? t("work.loading")
          : words > 0
            ? t("work.words", { count: words.toLocaleString(locale) })
            : job.kind !== "search" && t("work.reading")}
      </p>
    </div>
  );
};
