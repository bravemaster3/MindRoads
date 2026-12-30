import { waitingFixes } from "@mindroads/engine";
import { Button, Info, Notice } from "@mindroads/ui";
import { useState } from "react";
import { useT } from "../i18n.tsx";
import { assistantLink } from "../host.ts";
import { turnOn, useAssistant } from "./assistant.ts";
import { useMaker } from "./maker.ts";

/** Something to paste elsewhere, with a button that copies it. */
export const Copy = ({ text }: { text: string }) => {
  const { t } = useT();
  const [done, setDone] = useState(false);
  return (
    <div className="mr-copy">
      <code tabIndex={0}>{text}</code>
      <Button
        onClick={() =>
          void navigator.clipboard.writeText(text).then(
            () => setDone(true),
            () => setDone(false),
          )
        }
      >
        {t(done ? "assistant.copied" : "assistant.copy")}
      </Button>
    </div>
  );
};

const NAMES = { claude: "Claude Code", codex: "Codex" } as const;
type Name = keyof typeof NAMES;

/** Lets the app do what the line to copy does. */
const Connect = () => {
  const { t } = useT();
  const [busy, setBusy] = useState<Name | null>(null);
  const [told, setTold] = useState<{
    name: string;
    is: "yes" | "missing" | "failed";
    why: string;
  }>();
  const connect = async (id: Name) => {
    const name = NAMES[id];
    setBusy(id);
    setTold(undefined);
    try {
      setTold({ name, is: (await assistantLink.connect(id)) ? "yes" : "missing", why: "" });
    } catch (error) {
      setTold({ name, is: "failed", why: error instanceof Error ? error.message : String(error) });
    }
    setBusy(null);
  };
  return (
    <>
      <div className="mr-sheet-actions">
        {(["claude", "codex"] as const).map((id) => (
          <Button key={id} kind="primary" disabled={busy !== null} onClick={() => void connect(id)}>
            {t(busy === id ? "assistant.adding" : "assistant.add", { name: NAMES[id] })}
          </Button>
        ))}
      </div>
      {told && (
        <Notice tone={told.is === "yes" ? "info" : "error"}>
          {t(`assistant.add.${told.is}`, { name: told.name, reason: told.why })}
        </Notice>
      )}
    </>
  );
};

/** Without dashes, because some shells take "--" away. */
const commandsFor = (program: string) => {
  const file = `"${program}"`;
  return {
    claude: `claude mcp add --scope user mindroads ${file} assistant`,
    codex: `codex mcp add mindroads -- ${file} assistant`,
    config: `[mcp_servers.mindroads]\ncommand = ${JSON.stringify(program)}\nargs = ["assistant"]`,
  };
};

export const AssistantPage = () => {
  const { t, locale } = useT();
  const { on, program, problem, checks, heard } = useAssistant();
  const { projects } = useMaker();
  const commands = program && commandsFor(program);
  const time = new Intl.DateTimeFormat(locale, { timeStyle: "medium" });
  const mine = projects.filter(
    (p) => checks[p.id]?.open || waitingFixes(checks[p.id], p).length > 0,
  );
  return (
    <main className="mr-page">
      <a className="mr-back" href="#/models">
        {t("models.title")}
      </a>
      <div className="mr-headed">
        <h1 className="mr-display">{t("assistant.title")}</h1>
        <Info label={t("info.open")}>{t("assistant.how")}</Info>
      </div>
      <div className="mr-pair">
        <section className="mr-card-plain mr-account">
          <p>{t("assistant.what")}</p>
          <ul>
            <li>{t("assistant.sees")}</li>
            <li>{t("assistant.goes")}</li>
            <li>{t("assistant.never")}</li>
            <li>{t("assistant.cost")}</li>
          </ul>
          <label className="mr-account-check">
            <input type="checkbox" checked={on} onChange={(e) => void turnOn(e.target.checked)} />
            {t("assistant.on")}
          </label>
          {problem && <Notice tone="error">{t("assistant.problem", { reason: problem })}</Notice>}
        </section>
        {commands && (
          <div className="mr-stack">
            <section className="mr-card-plain mr-account">
              <h2>{t("assistant.connect")}</h2>
              <p>{t("assistant.once")}</p>
              <Connect />
              <details>
                <summary>{t("assistant.byHand")}</summary>
                <p>{t("assistant.byHandHow")}</p>
                <h3>Claude Code</h3>
                <Copy text={commands.claude} />
                <h3>Codex</h3>
                <Copy text={commands.codex} />
                <h3>{t("assistant.file")}</h3>
                <Copy text={commands.config} />
              </details>
              <p role="status">
                {heard[0]
                  ? t("assistant.last", { time: time.format(heard[0].at) })
                  : t("assistant.nobody")}
              </p>
            </section>
            <section className="mr-card-plain mr-account">
              <h2>{t("assistant.then")}</h2>
              <p>{t("assistant.thenHow")}</p>
              {mine.map((p) => (
                <a key={p.id} href={`#/road/${p.id}/check`}>
                  {p.scope?.title ?? p.request.topic}
                </a>
              ))}
            </section>
          </div>
        )}
      </div>
      {heard.length > 0 && (
        <details>
          <summary>{t("assistant.heard")}</summary>
          <ul className="mr-heard">
            {heard.map((h, i) => (
              <li key={`${h.at} ${i}`}>
                <time>{time.format(h.at)}</time> <code>{h.tool}</code> {h.detail}
              </li>
            ))}
          </ul>
        </details>
      )}
    </main>
  );
};
