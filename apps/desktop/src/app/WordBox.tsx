import { isPassage, MOST_PICKED, type Id } from "@mindroads/format";
import { LANGUAGES, directionOf, languageIn } from "@mindroads/i18n";
import {
  FromDictionary,
  InDictionary,
  WRITTEN,
  placeFor,
  placed,
  useSheet,
  useSpot,
  type Spot,
} from "@mindroads/renderers";
import type { DictionaryAnswer } from "@mindroads/retrieval";
import { Button, Info } from "@mindroads/ui";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useT } from "../i18n.tsx";
import { useAsides, useClickIn, wordOf } from "./asides.ts";
import { inDictionaries } from "./dictionary.ts";
import { explain, translateClicksInto, useMaker } from "./maker.ts";
import { nameOf as nameOfModel, useModels } from "./models.ts";

const Languages = ({
  id,
  from,
  value,
  off = false,
}: {
  id: string;
  from: string;
  value: string | null;
  off?: boolean;
}) => {
  const { t, locale } = useT();
  const nameOf = languageIn(locale);
  const own = new Intl.Locale(from).language;
  const languages = LANGUAGES.filter((l) => l !== own).sort((a, b) =>
    nameOf(a).localeCompare(nameOf(b), locale),
  );
  return (
    <select
      id={id}
      value={value ?? ""}
      onChange={(e) => void translateClicksInto(e.target.value || null)}
    >
      {off && <option value="">{t("click.off")}</option>}
      {languages.map((l) => (
        <option key={l} value={l}>
          {nameOf(l)}
        </option>
      ))}
    </select>
  );
};

/** One language for every roadmap. It can also be changed in the box of a word. */
export const ClickLanguage = ({
  roadmap,
  own,
  open,
}: {
  roadmap: Id;
  own: string;
  /** A lesson is open, and not the map. */
  open: boolean;
}) => {
  const { t } = useT();
  const { from, to } = useClickIn(roadmap, own);
  const id = useId();
  const [word, setWord] = useState("");
  return (
    <>
      <div className="mr-reading-row">
        <label htmlFor={id}>{t("click.title")}</label>
        <Languages id={id} from={from} value={to} off />
        <Info label={t("info.open")}>{t("click.note")}</Info>
      </div>
      {to && open && (
        // For whoever does not use a mouse, and for words that stand somewhere else.
        <form
          className="mr-lookup"
          onSubmit={(e) => {
            e.preventDefault();
            const text = word.replace(/\s+/g, " ").trim();
            if (text)
              document.dispatchEvent(
                new CustomEvent(WRITTEN, {
                  detail: {
                    word: text,
                    around: [],
                    sentence: text,
                    passage: isPassage(text),
                    ...placeFor(e.currentTarget.getBoundingClientRect()),
                  } satisfies Spot,
                }),
              );
          }}
        >
          <label htmlFor={`${id}word`}>{t("click.type")}</label>
          <input
            id={`${id}word`}
            value={word}
            maxLength={MOST_PICKED}
            lang={from}
            onChange={(e) => setWord(e.target.value)}
          />
          <Button type="submit">{t("click.find")}</Button>
        </form>
      )}
    </>
  );
};

type Found = DictionaryAnswer | "looking" | "offline";

const Box = ({
  spot,
  roadmap,
  step,
  from,
  to,
  about,
  onClose,
}: {
  spot: Spot;
  roadmap: Id;
  step: Id;
  from: string;
  to: string;
  about: string;
  onClose: () => void;
}) => {
  const { t, locale } = useT();
  const id = useId();
  const asides = useAsides();
  const { installed } = useModels();
  const { running, aside, problem } = useMaker();
  const { word: picked, around, sentence, passage } = spot;
  const tooLong = picked.length > MOST_PICKED;
  const wish = useMemo(
    () => ({ roadmap, word: picked, sentence, from, to, about }),
    [roadmap, picked, sentence, from, to, about],
  );
  const { said, prepared, together, waits, failed } = wordOf(asides, wish, around, step);
  const known = said !== undefined || prepared !== undefined;
  const [found, setFound] = useState<Found>("looking");
  const canAsk = installed.length > 0;
  useEffect(() => {
    if (known || tooLong) return;
    if (passage) {
      // No dictionary has sentences.
      if (canAsk) explain(wish);
      return;
    }
    let live = true;
    inDictionaries([wish.word], from, to).then(
      (answer) => {
        if (!live) return;
        setFound(answer);
        if (!answer.whole && canAsk) explain(wish);
      },
      () => {
        if (!live) return;
        setFound("offline");
        if (canAsk) explain(wish);
      },
    );
    return () => {
      live = false;
    };
  }, [known, tooLong, passage, from, to, canAsk, wish]);
  const sheet = useSheet(spot);
  const answer = typeof found === "string" ? null : found;
  const whole = answer?.whole;
  const word = said?.expression ?? prepared?.expression ?? whole?.expression ?? wish.word;
  const mine = running !== null && aside?.kind === "word";
  return (
    <section
      ref={sheet}
      className="mr-wordbox"
      role="dialog"
      aria-labelledby={`${id}h`}
      data-above={spot.above || undefined}
      style={placed(spot)}
    >
      <div className="mr-wordbox-top">
        {passage ? (
          <h2 id={`${id}h`}>{t("click.passage")}</h2>
        ) : (
          <h2 id={`${id}h`} aria-label={t("click.box", { word })}>
            <bdi lang={from}>{word}</bdi>
          </h2>
        )}
        <button type="button" className="mr-link" onClick={onClose}>
          {t("click.close")}
        </button>
      </div>
      <div role="status">
        {tooLong ? (
          <p>{t("click.long")}</p>
        ) : passage && !said ? (
          !canAsk && <p>{t("click.model")}</p>
        ) : said || prepared ? (
          <>
            <p className={passage ? undefined : "mr-meaning"} lang={to} dir={directionOf(to)}>
              {(said ?? prepared)!.word}
            </p>
            {said?.meaning && (
              <p lang={to} dir={directionOf(to)}>
                {said.meaning}
              </p>
            )}
            <small>
              {t(
                said && !said.meaning ? "click.translated" : said ? "click.said" : "click.prepared",
                {
                  model: nameOfModel((said ?? prepared)!.model),
                },
              )}
            </small>
          </>
        ) : found === "looking" ? (
          <p>{t("click.looking")}</p>
        ) : found === "offline" ? (
          <p>{t("click.offline")}</p>
        ) : (
          <InDictionary answer={answer!} from={from} to={to} say={t} locale={locale} />
        )}
        {together && !said && (
          <p>
            {t("click.together")} <strong lang={from}>{together.expression}</strong>:{" "}
            <span lang={to}>{together.word}</span>
          </p>
        )}
        {!known && answer && <FromDictionary answer={answer} say={t} />}
        {waits && problem === null && (
          <p>{t(mine ? (passage ? "click.translating" : "click.asking") : "click.waits")}</p>
        )}
        {waits && problem !== null && <p>{t("make.problem", { reason: problem.reason })}</p>}
        {failed && !waits && <p>{t(passage ? "click.untranslated" : "click.failed")}</p>}
      </div>
      <footer>
        {canAsk &&
          !tooLong &&
          !said &&
          !waits &&
          (passage ? failed : known || found !== "looking") && (
            <Button onClick={() => explain(wish)}>
              {t(passage ? "click.again" : "click.explain")}
            </Button>
          )}
        <span className="mr-in">
          <label htmlFor={`${id}l`}>{t("click.language")}</label>
          <Languages id={`${id}l`} from={from} value={to} />
        </span>
      </footer>
    </section>
  );
};

/**
 * A click or a tap on a word shows that word. A selection shows what is selected: at once with a
 * mouse, and with a finger after a tap on the button, because the selection is still growing then
 * and the menu of the phone stands beside it.
 */
export const WordBox = (props: {
  roadmap: Id;
  step: Id;
  from: string;
  to: string;
  about: string;
}) => {
  const { from, to } = props;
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
        <Box key={`${spot.word} ${spot.sentence} ${to}`} {...props} spot={spot} onClose={close} />
      )}
    </div>,
    document.body,
  );
};
