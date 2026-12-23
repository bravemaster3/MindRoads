import {
  buildStep,
  stepDraftJsonSchema,
  stepWriterMessages,
  STEP_WRITER_VERSION,
} from "@mindroads/engine";
import { generateJson } from "@mindroads/providers";
import { Button, Notice } from "@mindroads/ui";
import { useEffect, useState } from "react";
import { inDesktopApp, model } from "../host.ts";
import { useT } from "../i18n.tsx";
import { Heading } from "./Lab.tsx";
import { orbitGoal, orbitPassages } from "./samples.ts";

type State =
  | { phase: "idle" | "loading" }
  | { phase: "writing"; count: number }
  | { phase: "done"; matched: number; total: number; record: unknown }
  | { phase: "failed"; reason: string; record?: unknown };

export const WriterLab = () => {
  const { t } = useT();
  const [names, setNames] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [state, setState] = useState<State>({ phase: "idle" });
  useEffect(() => {
    if (!inDesktopApp) return;
    model.list().then(
      (found) => {
        setNames(found);
        setName(found[0] ?? "");
      },
      (error: unknown) => setState({ phase: "failed", reason: String(error) }),
    );
  }, []);

  const write = async () => {
    setState({ phase: "loading" });
    try {
      const { loadMs } = await model.start({ model: name, contextTokens: 8192 });
      setState({ phase: "writing", count: 0 });
      const answer = await generateJson(
        model,
        {
          messages: stepWriterMessages({
            goal: orbitGoal,
            level: "starter",
            language: "English",
            passages: orbitPassages,
          }),
          schema: stepDraftJsonSchema(),
          maxTokens: 3000,
        },
        (text) => setState({ phase: "writing", count: text.length }),
      );
      const built = buildStep(answer.value, orbitGoal, 15, orbitPassages);
      const record = {
        model: name,
        prompt: STEP_WRITER_VERSION,
        loadMs,
        timings: answer.timings,
        built,
        draft: answer.value,
      };
      setState(
        built.ok
          ? {
              phase: "done",
              matched: built.quotes.filter((q) => q.result === "exact" || q.result === "close")
                .length,
              total: built.quotes.length,
              record,
            }
          : { phase: "failed", reason: built.errors.join("; "), record },
      );
    } catch (error) {
      setState({ phase: "failed", reason: error instanceof Error ? error.message : String(error) });
    }
  };
  const busy = state.phase === "loading" || state.phase === "writing";
  if (!inDesktopApp)
    return (
      <section>
        <Heading>{t("lab.writer.title")}</Heading>
        <Notice tone="info">{t("lab.writer.desktop")}</Notice>
      </section>
    );
  return (
    <section className="flex max-w-[68ch] flex-col items-start gap-4">
      <Heading>{t("lab.writer.title")}</Heading>
      {names.length === 0 ? (
        <Notice tone="info">{t("lab.writer.none")}</Notice>
      ) : (
        <>
          <label className="flex w-full flex-col gap-1">
            {t("lab.writer.model")}
            <select
              value={name}
              disabled={busy}
              onChange={(e) => setName(e.target.value)}
              className="min-h-11 rounded-lg border border-[color:var(--mr-rule)] bg-[color:var(--mr-surface)] px-3"
            >
              {names.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <div className="flex gap-3">
            <Button kind="primary" disabled={busy} onClick={() => void write()}>
              {t("lab.writer.start")}
            </Button>
            <Button onClick={() => void model.stop()}>{t("lab.writer.stop")}</Button>
          </div>
        </>
      )}
      {state.phase === "loading" && <Notice tone="info">{t("lab.writer.loading")}</Notice>}
      {state.phase === "writing" && (
        <Notice tone="info">{t("lab.writer.writing", { count: state.count })}</Notice>
      )}
      {state.phase === "done" && (
        <Notice tone="good">
          {t("lab.writer.valid", { matched: state.matched, total: state.total })}
        </Notice>
      )}
      {state.phase === "failed" && (
        <Notice tone="error">{t("lab.writer.failed", { reason: state.reason })}</Notice>
      )}
      {"record" in state && state.record !== undefined && (
        <pre
          data-testid="writer-record"
          className="max-h-[50vh] w-full overflow-auto rounded-lg bg-[color:var(--mr-sunken)] p-4 text-[length:var(--mr-text-small)]"
        >
          {JSON.stringify(state.record, null, 2)}
        </pre>
      )}
    </section>
  );
};
