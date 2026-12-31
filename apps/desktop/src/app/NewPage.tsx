import { linksIn, type Request } from "@mindroads/engine";
import { Button, Info, Notice } from "@mindroads/ui";
import { useEffect, useState, type FormEvent } from "react";
import { useT } from "../i18n.tsx";
import { turnOn, useAssistant } from "./assistant.ts";
import { AskBox, useAsk } from "./Ask.tsx";
import { LANGUAGES, languageIn } from "@mindroads/i18n";
import { create, useMaker } from "./maker.ts";
import { choiceOf, fitsOf, look, nameOf, useModels } from "./models.ts";
import { Suggestion } from "./ModelsPage.tsx";

const LEVELS = ["starter", "intermediate", "advanced"] as const;
const DEPTHS = ["quick", "solid", "deep"] as const;

export const Choices = <T extends string>({
  name,
  title,
  options,
  value,
  onChange,
}: {
  name: string;
  title: string;
  options: { value: T; label: string; note: string }[];
  value: T;
  onChange: (value: T) => void;
}) => (
  <fieldset className="mr-choices">
    <legend>{title}</legend>
    {options.map((o) => (
      <label key={o.value}>
        <input
          type="radio"
          name={name}
          value={o.value}
          checked={o.value === value}
          onChange={() => onChange(o.value)}
        />
        <span>
          <strong>{o.label}</strong>
          <small>{o.note}</small>
        </span>
      </label>
    ))}
  </fieldset>
);

const LONGEST_TOPIC = 200;
/** A topic is a few words. Links and whole paragraphs belong in the box below it. */
const partTopic = (text: string): [topic: string, rest: string] => {
  const links = linksIn(text);
  const words = links.reduce((x, link) => x.replace(link, " "), text).replace(/\s+/g, " ");
  return words.length > LONGEST_TOPIC
    ? ["", text]
    : [links.length ? words.trim() : text, links.join(" ")];
};

export const NewPage = ({ topic: asked }: { topic: string }) => {
  const { t, locale } = useT();
  const models = useModels();
  const working = useMaker().running !== null;
  const { on } = useAssistant();
  const [who, setWho] = useState<"model" | "assistant">("model");
  const own = who === "assistant";
  const [chosen, setChosen] = useState("");
  const name = models.installed.includes(chosen) ? chosen : (choiceOf(models) ?? "");
  const fit = fitsOf(models).find((f) => f.model.file === name);
  const [problem, setProblem] = useState<string | null>(null);
  const [topic, setTopic] = useState(() => partTopic(asked)[0]);
  const purpose = useAsk(partTopic(asked)[1]);
  const { look: readLinks, text: about } = purpose;
  const [level, setLevel] = useState<Request["level"]>("starter");
  const [depth, setDepth] = useState<Request["depth"]>("solid");
  const [language, setLanguage] = useState(() => {
    const own = new Intl.Locale(locale).language;
    return LANGUAGES.includes(own) ? own : "en";
  });
  useEffect(() => {
    // Only for what came along from the start page.
    readLinks(about);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    void look(working);
  }, [working]);
  const named = languageIn(locale);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setProblem(null);
    try {
      const given = await purpose.collect();
      if (!given) return;
      const request: Request = {
        topic: topic.trim(),
        level,
        depth,
        language,
        ...(about.trim() ? { purpose: about.trim() } : {}),
      };
      const id = await create(request, name, given, own);
      if (own && !on) await turnOn(true);
      location.hash = `#/road/${id}`;
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  };
  return (
    <main className="mr-page">
      <a className="mr-back" href="#/">
        {t("road.back")}
      </a>
      <h1 className="mr-display">{t("new.title")}</h1>
      {!own && (models.installed.length === 0 || models.getting) && (
        <>
          <p>
            {t("new.noModel")}{" "}
            <button type="button" className="mr-link" onClick={() => setWho("assistant")}>
              {t("new.noModel.own")}
            </button>
          </p>
          <Suggestion />
        </>
      )}
      {problem !== null && <Notice tone="error">{t("make.problem", { reason: problem })}</Notice>}
      <form className="mr-form" onSubmit={(e) => void submit(e)}>
        <label className="mr-field">
          {t("new.topic")}
          <input
            type="text"
            required
            maxLength={2000}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            onBlur={() => {
              const [words, rest] = partTopic(topic);
              if (!rest) return;
              setTopic(words);
              const all = `${about} ${rest}`.trim();
              purpose.setText(all);
              readLinks(all);
            }}
          />
        </label>
        <AskBox ask={purpose} label={t("new.purpose")} placeholder={t("new.purposeExample")} />
        <Choices
          name="level"
          title={t("new.level")}
          value={level}
          onChange={setLevel}
          options={LEVELS.map((value) => ({
            value,
            label: t(`new.level.${value}`),
            note: t(`new.level.${value}.note`),
          }))}
        />
        <Choices
          name="depth"
          title={t("new.depth")}
          value={depth}
          onChange={setDepth}
          options={DEPTHS.map((value) => ({
            value,
            label: t(`new.depth.${value}`),
            note: t(`new.depth.${value}.note`),
          }))}
        />
        <Choices
          name="who"
          title={t("new.who")}
          value={who}
          onChange={setWho}
          options={(["model", "assistant"] as const).map((value) => ({
            value,
            label: t(`new.who.${value}`),
            note: t(`new.who.${value}.note`),
          }))}
        />
        {own && <Notice tone="info">{t("new.who.sees")}</Notice>}
        <div className="mr-pair">
          <label className="mr-field">
            {t("new.language")}
            <select value={language} onChange={(e) => setLanguage(e.target.value)}>
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {named(l)}
                </option>
              ))}
            </select>
          </label>
          {!own && models.installed.length > 1 && (
            <label className="mr-field">
              {t("new.model")}
              <select value={name} onChange={(e) => setChosen(e.target.value)}>
                {models.installed.map((m) => (
                  <option key={m} value={m}>
                    {nameOf(m)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {!own && fit && models.installed.length > 1 && (
          <p className="mr-note">{t(`models.use.${fit.model.quality}` as "models.use.1")}</p>
        )}
        {!own && fit && (!fit.freeNow || !fit.place) && (
          <Notice tone="warning">{t("new.full", { name: fit.model.name })}</Notice>
        )}
        {!own && fit?.place && (
          <p className="mr-note">
            {t("new.time", { minutes: Math.max(1, Math.round(fit.seconds / 60)) })}{" "}
            <a href="#/models">{t("new.models")}</a>
          </p>
        )}
        {!own && (
          <p className="mr-note mr-headed">
            {t("new.short")} <Info label={t("info.open")}>{t("new.privacy")}</Info>
          </p>
        )}
        <Button
          type="submit"
          kind="primary"
          className="mr-button mr-wide"
          disabled={(!own && !name) || !topic.trim() || purpose.sending}
        >
          {t(own ? "new.give" : "new.plan")}
        </Button>
      </form>
    </main>
  );
};
