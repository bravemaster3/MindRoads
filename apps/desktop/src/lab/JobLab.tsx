import { Button, Notice } from "@mindroads/ui";
import { useState } from "react";
import { inDesktopApp, jobClock } from "../host.ts";
import { useT } from "../i18n.tsx";
import { Heading } from "./Lab.tsx";

const EVERY_MS = 1000;
const minutes = Number(new URLSearchParams(location.search).get("minutes")) || 20;

const gapMeter = () => {
  let last = performance.now();
  let longest = 0;
  return (now = performance.now()) => {
    longest = Math.max(longest, now - last);
    last = now;
    return Math.round(longest);
  };
};

export const JobLab = () => {
  const { t } = useT();
  const total = (minutes * 60_000) / EVERY_MS;
  const [run, setRun] = useState<{ done: number; gap: number; pageGap: number; hidden: number }>();
  const [error, setError] = useState<string>();
  const running = run !== undefined && run.done < total;

  const start = async () => {
    setError(undefined);
    setRun({ done: 0, gap: 0, pageGap: 0, hidden: 0 });
    const worker = new Worker(new URL("./job.worker.ts", import.meta.url), { type: "module" });
    const [coreGap, pageGap] = [gapMeter(), gapMeter()];
    let page = 0;
    let hidden = 0;
    const timer = setInterval(() => (page = pageGap()), EVERY_MS);
    try {
      await new Promise<void>((resolve, reject) => {
        let done = 0;
        worker.onerror = (e) => reject(new Error(e.message));
        worker.onmessage = () => {
          done += 1;
          if (document.hidden) hidden += 1;
          setRun({ done, gap: coreGap(), pageGap: page, hidden });
          if (done === total) resolve();
        };
        jobClock
          .run({ everyMs: EVERY_MS, ticks: total }, ({ sequence }) => worker.postMessage(sequence))
          .catch(reject);
      });
    } catch (reason) {
      setError(String(reason));
    } finally {
      clearInterval(timer);
      worker.terminate();
    }
  };
  return (
    <section className="flex max-w-[68ch] flex-col items-start gap-4">
      <Heading>{t("lab.job.title")}</Heading>
      {inDesktopApp ? (
        <Button kind="primary" disabled={running} onClick={() => void start()}>
          {t("lab.job.start", { minutes })}
        </Button>
      ) : (
        <Notice tone="info">{t("lab.writer.desktop")}</Notice>
      )}
      {run && (
        <div data-testid="job" data-run={JSON.stringify(run)}>
          <p>{t("lab.job.progress", { done: run.done, total, gap: run.gap })}</p>
          <p>{t("lab.job.pageTimer", { gap: run.pageGap })}</p>
        </div>
      )}
      {run?.done === total && <Notice tone="good">{t("lab.job.done")}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
    </section>
  );
};
