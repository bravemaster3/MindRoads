import { LANGUAGES, languageIn } from "@mindroads/i18n";
import {
  FromDictionary,
  InDictionary,
  placed,
  useSheet,
  useSpot,
  type Spot,
} from "@mindroads/renderers";
import { lookUp, type DictionaryAnswer } from "@mindroads/retrieval/dictionary";
import { Button } from "@mindroads/ui";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useT } from "./words.ts";

/**
 * A click on a word in a lesson shows it in a language that the reader chose. The browser asks
 * Wiktionary and Wikipedia itself, so the hub never learns which words somebody does not know.
 */
const KEY = "mindroads.words";
const listeners = new Set<() => void>();
const stored = () => {
  try {
    const kept = localStorage.getItem(KEY);
    return kept && LANGUAGES.includes(kept) ? kept : null;
  } catch {
    return null;
  }
};
const choose = (language: string) => {
  try {
    localStorage.setItem(KEY, language);
  } catch {
    // Then it cannot be turned on in this browser.
  }
  for (const listener of listeners) listener();
};
const useLanguage = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    stored,
    () => null,
  );

/** Names and order of languages differ between the server and a browser, so only the browser has them. */
const useInBrowser = () =>
  useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );

const TOO_LONG = 15_000;
const fetcher = {
  fetchPage: async (url: string) => {
    const answer = await fetch(url, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(TOO_LONG),
    });
    if (!answer.ok) throw new Error(String(answer.status));
    return {
      url: answer.url,
      fetchedAt: new Date().toISOString(),
      contentType: answer.headers.get("content-type") ?? "",
      body: await answer.text(),
    };
  },
};
/** While the page is open, so that nobody is asked twice. */
const known = new Map<string, Promise<DictionaryAnswer>>();
const find = (word: string, from: string, to: string) => {
  const key = `${from} ${to} ${word}`;
  const answer = known.get(key) ?? lookUp({ expressions: [word], from, to }, fetcher);
  known.set(key, answer);
  answer.catch(() => known.delete(key));
  return answer;
};

const Box = ({
  spot,
  from,
  to,
  onClose,
}: {
  spot: Spot;
  from: string;
  to: string;
  onClose: () => void;
}) => {
  const { t, locale } = useT();
  const id = useId();
  const sheet = useSheet(spot);
  const [found, setFound] = useState<DictionaryAnswer | "looking" | "offline">("looking");
  const { word, passage } = spot;
  useEffect(() => {
    if (passage) return;
    let live = true;
    find(word, from, to).then(
      (answer) => live && setFound(answer),
      () => live && setFound("offline"),
    );
    return () => {
      live = false;
    };
  }, [word, passage, from, to]);
  return (
    <section
      ref={sheet}
      className="mr-wordbox"
      role="dialog"
      aria-labelledby={id}
      data-above={spot.above || undefined}
      style={placed(spot)}
    >
      <div className="mr-wordbox-top">
        <h2 id={id} aria-label={passage ? undefined : t("click.box", { word })}>
          {passage ? t("click.passage") : <bdi lang={from}>{word}</bdi>}
        </h2>
        <Button kind="quiet" onClick={onClose}>
          {t("click.close")}
        </Button>
      </div>
      <div role="status">
        {passage ? (
          <p>{t("hub.click.sentence")}</p>
        ) : typeof found === "string" ? (
          <p>{t(`click.${found}`)}</p>
        ) : (
          <>
            <InDictionary answer={found} from={from} to={to} say={t} locale={locale} />
            <FromDictionary answer={found} say={t} />
          </>
        )}
      </div>
    </section>
  );
};

const Pointing = ({ from, to }: { from: string; to: string }) => {
  const { t } = useT();
  const box = useRef<HTMLDivElement>(null);
  const { spot, ready, take, close } = useSpot(from, box);
  if (!spot && !ready) return null;
  return createPortal(
    <div ref={box}>
      {ready && !spot && (
        <div className="mr-pickbar">
          <Button onClick={take}>{t("click.translate")}</Button>
        </div>
      )}
      {spot && (
        <Box
          key={`${spot.word} ${spot.top} ${to}`}
          spot={spot}
          from={from}
          to={to}
          onClose={close}
        />
      )}
    </div>,
    document.body,
  );
};

/** Above a lesson. Off until the reader chooses a language. */
export const WordHelp = ({ from }: { from: string }) => {
  const { t, locale } = useT();
  const id = useId();
  const chosen = useLanguage();
  const own = new Intl.Locale(from).language;
  const to = chosen === own ? null : chosen;
  const nameOf = languageIn(locale);
  const languages = useInBrowser()
    ? LANGUAGES.filter((l) => l !== own).sort((a, b) => nameOf(a).localeCompare(nameOf(b), locale))
    : [];
  return (
    <div className="hub-words">
      <label htmlFor={id}>{t("click.title")}</label>
      <select
        id={id}
        value={to ?? ""}
        aria-describedby={`${id}n`}
        onChange={(e) => choose(e.target.value)}
      >
        <option value="">{t("click.off")}</option>
        {languages.map((l) => (
          <option key={l} value={l}>
            {nameOf(l)}
          </option>
        ))}
      </select>
      <small id={`${id}n`}>{t("hub.click.note")}</small>
      {to && <Pointing from={from} to={to} />}
    </div>
  );
};
