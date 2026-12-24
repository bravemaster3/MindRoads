import type { Request } from "@mindroads/engine";
import { Button, Notice } from "@mindroads/ui";
import { useEffect, useState, type FormEvent } from "react";
import { useT } from "../i18n.tsx";
import { create, useMaker } from "./maker.ts";
import { choiceOf, fitsOf, look, nameOf, useModels } from "./models.ts";
import { Suggestion } from "./ModelsPage.tsx";

const LANGUAGES = "en fr es pt de it nl sv pl tr ar hi bn zh ja ko vi id sw".split(" ");
const LEVELS = ["starter", "intermediate", "advanced"] as const;
const DEPTHS = ["quick", "solid", "deep"] as const;

const Choices = <T extends string>({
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

export const NewPage = ({ topic: asked }: { topic: string }) => {
  const { t, locale } = useT();
  const models = useModels();
  const working = useMaker().running !== null;
  const [chosen, setChosen] = useState("");
  const name = models.installed.includes(chosen) ? chosen : (choiceOf(models) ?? "");
  const fit = fitsOf(models).find((f) => f.model.file === name);
  const [problem, setProblem] = useState<string | null>(null);
  const [topic, setTopic] = useState(asked);
  const [purpose, setPurpose] = useState("");
  const [level, setLevel] = useState<Request["level"]>("starter");
  const [depth, setDepth] = useState<Request["depth"]>("solid");
  const [language, setLanguage] = useState(() => {
    const own = new Intl.Locale(locale).language;
    return LANGUAGES.includes(own) ? own : "en";
  });
  useEffect(() => {
    void look(working);
  }, [working]);
  const names = new Intl.DisplayNames([locale], { type: "language" });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setProblem(null);
    try {
      const request: Request = {
        topic: topic.trim(),
        level,
        depth,
        language,
        ...(purpose.trim() ? { purpose: purpose.trim() } : {}),
      };
      location.hash = `#/road/${await create(request, name)}`;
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
      {(models.installed.length === 0 || models.getting) && (
        <>
          <p>{t("new.noModel")}</p>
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
            maxLength={200}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
          />
        </label>
        <label className="mr-field">
          {t("new.purpose")}
          <input
            type="text"
            maxLength={300}
            value={purpose}
            placeholder={t("new.purposeExample")}
            onChange={(e) => setPurpose(e.target.value)}
          />
        </label>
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
        <div className="mr-pair">
          <label className="mr-field">
            {t("new.language")}
            <select value={language} onChange={(e) => setLanguage(e.target.value)}>
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {names.of(l)}
                </option>
              ))}
            </select>
          </label>
          {models.installed.length > 1 && (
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
        {fit && (!fit.freeNow || !fit.place) && (
          <Notice tone="warning">{t("new.full", { name: fit.model.name })}</Notice>
        )}
        {fit?.place && (
          <p className="mr-note">
            {t("new.time", { minutes: Math.max(1, Math.round(fit.seconds / 60)) })}{" "}
            <a href="#/models">{t("new.models")}</a>
          </p>
        )}
        <p className="mr-note">{t("new.privacy")}</p>
        <Button
          type="submit"
          kind="primary"
          className="mr-button mr-wide"
          disabled={!name || !topic.trim()}
        >
          {t("new.plan")}
        </Button>
      </form>
    </main>
  );
};
