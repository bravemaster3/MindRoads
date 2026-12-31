import { lessonText, type Project } from "@mindroads/engine";
import type { Content, Id, Step } from "@mindroads/format";
import { directionOf } from "@mindroads/i18n";
import type { StepLook } from "@mindroads/renderers";
import { Button, Info, Notice } from "@mindroads/ui";
import { useEffect, useId, useMemo } from "react";
import { inDesktopApp } from "../host.ts";
import { useT } from "../i18n.tsx";
import { codeOf, useAsides, useReading } from "./asides.ts";
import { LANGUAGES, languageIn } from "@mindroads/i18n";
import { CODE_LANGUAGES } from "./languages.ts";
import { compare, follow, readIn, resume, showCodeIn, translateAgain, useMaker } from "./maker.ts";
import { nameOf as nameOfModel, useModels } from "./models.ts";
import { SeeQueue } from "./SeeQueue.tsx";
import { ClickLanguage } from "./WordBox.tsx";

/** Says what is on the screen, so that this is translated first, and the next lesson after it. */
export const useFollow = (
  content: Content | undefined,
  project: Project | undefined,
  step?: Id,
  after?: Id,
) => {
  const { loaded } = useMaker();
  useEffect(() => {
    if (loaded) follow({ content, project, steps: [step, after].filter((x) => x !== undefined) });
  }, [loaded, content, project, step, after]);
};

export const languageOf = (tag: string) => ({ lang: tag, dir: directionOf(tag) });

/** Any roadmap in any language, on the map and in a lesson. The original is one press away. */
export const ReadIn = ({
  roadmap,
  original,
  step,
  whole,
  problemHere = false,
}: {
  roadmap: Id;
  /** The language it was written in. */
  original: string;
  /** The open lesson, as it was written. */
  step?: Step;
  /** Everything on this page is there in the other language. */
  whole: boolean;
  /** The page does not say itself that the work stopped. */
  problemHere?: boolean;
}) => {
  const { t, locale } = useT();
  const { installed } = useModels();
  const { running, aside, problem } = useMaker();
  const { language, layer, kept, known, step: inOther } = useReading(roadmap);
  const id = useId();
  if (!inDesktopApp) return null;
  const nameOf = languageIn(locale);
  const own = new Intl.Locale(original).language;
  const others = LANGUAGES.filter((l) => l !== own).sort((a, b) =>
    nameOf(a).localeCompare(nameOf(b), locale),
  );
  const translated = step && inOther(step);
  const pairs =
    translated && step.topics
      ? step.topics.flatMap((x, i) => {
          const now = translated.topics![i]!.label;
          return now === x.label ? [] : [{ was: x.label, now }];
        })
      : [];
  const busy = running === roadmap && aside?.kind === "texts" ? aside : null;
  const waits = language !== null && !whole && problem === null;
  const last = known.find((l) => l !== language);
  return (
    <div className="mr-reading">
      <div className="mr-reading-row">
        <label htmlFor={id}>{t("lang.title")}</label>
        <select
          id={id}
          value={language ?? own}
          onChange={(e) => void readIn(roadmap, e.target.value === own ? null : e.target.value)}
        >
          <option value={own}>{t("lang.original", { language: nameOf(own) })}</option>
          {installed.length > 0 &&
            others.map((l) => (
              <option key={l} value={l}>
                {nameOf(l)}
              </option>
            ))}
        </select>
        {language !== null ? (
          <Button onClick={() => void readIn(roadmap, null)}>{t("lang.showOriginal")}</Button>
        ) : (
          last && (
            <Button onClick={() => void readIn(roadmap, last)}>
              {t("lang.show", { language: nameOf(last) })}
            </Button>
          )
        )}
        {language !== null && whole && !busy && (
          <>
            <small>{t("lang.short")}</small>
            <Info label={t("info.open")}>
              {t("lang.note", {
                from: nameOf(own),
                model: layer?.model ? nameOfModel(layer.model) : t("lang.aModel"),
              })}
            </Info>
          </>
        )}
      </div>
      {installed.length === 0 && (
        <p>
          {t("lang.noModel")} <a href="#/models">{t("new.models")}</a>
        </p>
      )}
      <div role="status">
        {language !== null && (busy || waits) && installed.length > 0 && (
          <p>
            {busy
              ? t("lang.working", {
                  language: nameOf(language),
                  percent: Math.round((100 * busy.done) / busy.total),
                })
              : t("change.waits")}{" "}
            {waits && t(step ? "lang.meanwhile" : "lang.meanwhileMap")} {!busy && <SeeQueue />}
          </p>
        )}
      </div>
      {kept > 0 && !busy && (
        <p>
          {t("lang.kept", { count: kept })}{" "}
          <button type="button" className="mr-link" onClick={() => void translateAgain(roadmap)}>
            {t("make.again")}
          </button>
        </p>
      )}
      <ClickLanguage roadmap={roadmap} own={original} open={step !== undefined} />
      {problemHere && problem?.project === roadmap && (
        <Notice tone="error">
          <p>{t("make.problem", { reason: problem.reason })}</p>
          <Button onClick={resume}>{t("make.again")}</Button>
        </Notice>
      )}
      {pairs.length > 0 && (
        <details>
          <summary>{t("lang.terms", { language: nameOf(own) })}</summary>
          <dl>
            {pairs.map(({ was, now }) => (
              <div key={was}>
                <dt lang={original}>{was}</dt>
                <dd lang={language!}>{now}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </div>
  );
};

/** The model compares what a learner explains with the points that belong to it. */
export const useCompare = (
  roadmap: Id,
  step: Step,
  language: string,
): StepLook["compare"] | undefined => {
  const { t } = useT();
  const { told, heard } = useAsides();
  const { installed } = useModels();
  const { aside, problem } = useMaker();
  const reads = aside?.kind === "tell";
  const canAsk = inDesktopApp && installed.length > 0;
  return useMemo(() => {
    if (!canAsk) return undefined;
    return (b) => {
      const waits = told.some((x) => x.block === b.id);
      const last = waits ? undefined : heard[b.id];
      return {
        told: last?.result ? { ...last.result, text: last.text } : null,
        waits: waits && problem === null,
        failed: last?.result === null || (waits && problem !== null),
        note: waits ? (
          <p>
            {problem
              ? t("make.problem", { reason: problem.reason })
              : t(reads ? "tell.reads" : "click.waits")}
          </p>
        ) : last ? (
          <small>
            {last.result ? t("tell.by", { model: nameOfModel(last.model) }) : t("tell.failed")}
          </small>
        ) : null,
        send: (text) =>
          void compare({
            roadmap,
            block: b.id,
            prompt: b.prompt,
            points: b.mustMention,
            text,
            lesson: lessonText(step),
            language,
          }),
      };
    };
  }, [canAsk, told, heard, problem, reads, roadmap, step, language, t]);
};

/** What stands above each snippet: its language, and the way to another one. */
export const useSnippets = (
  roadmap: Id,
  about: string,
  language: string,
): NonNullable<StepLook["snippet"]> | undefined => {
  const { t } = useT();
  const asides = useAsides();
  const { installed } = useModels();
  const { running, aside } = useMaker();
  const making = running === roadmap && aside?.kind === "code";
  const canChoose = inDesktopApp && installed.length > 0;
  return useMemo(() => {
    if (!canChoose) return undefined;
    return (snippet, shows) => {
      if (!Object.hasOwn(CODE_LANGUAGES, snippet.language)) return null;
      const { to, made, waiting, failed } = codeOf(asides, roadmap, snippet);
      const names = Object.entries(CODE_LANGUAGES).filter(([key]) => key !== snippet.language);
      const wish = {
        roadmap,
        snippet: { language: snippet.language, source: snippet.source },
        shows,
        about,
        language,
      };
      return {
        visual: made?.visual.source ? made.visual : snippet,
        head: (
          <label className="mr-codein">
            <span>{t("code.language")}</span>
            <select
              value={waiting ?? to ?? snippet.language}
              onChange={(e) =>
                void showCodeIn(wish, e.target.value === snippet.language ? null : e.target.value)
              }
            >
              <option value={snippet.language}>
                {t("lang.original", { language: CODE_LANGUAGES[snippet.language]! })}
              </option>
              {names.map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        ),
        note: (
          <div role="status" className="mr-codenote">
            {waiting ? (
              <p>
                {t(making ? "code.working" : "change.waits", {
                  language: CODE_LANGUAGES[waiting]!,
                })}{" "}
                {!making && <SeeQueue />}
              </p>
            ) : failed[0] ? (
              <p>{t("code.failed", { language: CODE_LANGUAGES[failed[0]]! })}</p>
            ) : made ? (
              <p>
                {made.note}{" "}
                {made.visual.source &&
                  t("code.note", {
                    model: made.model ? nameOfModel(made.model) : t("lang.aModel"),
                  })}
              </p>
            ) : null}
          </div>
        ),
      };
    };
  }, [canChoose, asides, roadmap, about, language, making, t]);
};
