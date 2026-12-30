import { isPassage, MOST_PICKED, type Id } from "@mindroads/format";
import { directionOf } from "@mindroads/i18n";
import { mark, picked, placeFor, pointed, type Spot } from "@mindroads/renderers";
import type { DictionaryAnswer, DictionaryWord } from "@mindroads/retrieval";
import { Button, Info } from "@mindroads/ui";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useT } from "../i18n.tsx";
import { useAsides, useClickIn, wordOf } from "./asides.ts";
import { inDictionaries } from "./dictionary.ts";
import { LANGUAGES, languageIn } from "./languages.ts";
import { explain, translateClicksInto, useMaker } from "./maker.ts";
import { nameOf as nameOfModel, useModels } from "./models.ts";

/** A word that somebody wrote instead of clicking, for the box of the open lesson. */
const WRITTEN = "mr-written-word";
/** Below this width the box is a sheet at the bottom of the screen, as in app.css. */
const PHONE = "(max-width: 600px)";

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

const Meaning = ({ word, wanted }: { word: DictionaryWord; wanted: string }) => {
  const { t, locale } = useT();
  return (
    <>
      {word.base && <small>{t("click.form", { base: word.base })}</small>}
      {word.language !== new Intl.Locale(wanted).language && (
        <small>{t("click.english", { language: languageIn(locale)(wanted) })}</small>
      )}
      <p className="mr-meaning" lang={word.language} dir={directionOf(word.language)}>
        {word.words.join("; ")}
      </p>
    </>
  );
};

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
  const { t } = useT();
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
  const sheet = useRef<HTMLElement>(null);
  useEffect(() => {
    // On a phone the box lies over the bottom of the page, and never over the word itself.
    const box = sheet.current;
    if (!box || !matchMedia(PHONE).matches) return;
    // It grows when the answer comes.
    const grows = new ResizeObserver(() => {
      const free = window.innerHeight - box.offsetHeight - 16;
      const hidden = spot.bottom - window.scrollY - free;
      if (hidden > 0) window.scrollBy({ top: hidden, behavior: "instant" });
    });
    grows.observe(box);
    return () => grows.disconnect();
  }, [spot]);
  const answer = typeof found === "string" ? null : found;
  const whole = answer?.whole;
  const word = said?.expression ?? prepared?.expression ?? whole?.expression ?? wish.word;
  const mine = running !== null && aside?.kind === "word";
  const source = whole ?? answer?.parts[0];
  return (
    <section
      ref={sheet}
      className="mr-wordbox"
      role="dialog"
      aria-labelledby={`${id}h`}
      data-above={spot.above || undefined}
      style={{
        // Also when the window becomes narrower while the box is open.
        ["--left" as string]: `min(${spot.left}px, 100% - 12px - min(22rem, 100% - 24px))`,
        ["--top" as string]: `${spot.top}px`,
      }}
    >
      <header>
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
      </header>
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
        ) : whole ? (
          <Meaning word={whole} wanted={to} />
        ) : answer!.parts.length > 0 ? (
          <>
            <small>{t("click.parts")}</small>
            <ul>
              {answer!.parts.map((x) => (
                <li key={x.expression}>
                  <strong lang={from}>{x.expression}</strong>
                  <Meaning word={x} wanted={to} />
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>{t("click.none")}</p>
        )}
        {together && !said && (
          <p>
            {t("click.together")} <strong lang={from}>{together.expression}</strong>:{" "}
            <span lang={to}>{together.word}</span>
          </p>
        )}
        {!known && source && (
          <small>
            {t("click.from", { source: source.source })}{" "}
            <a href={source.url} target="_blank" rel="noreferrer">
              {t("click.licence")}
            </a>{" "}
            (CC BY-SA)
          </small>
        )}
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
  const [spot, setSpot] = useState<Spot | null>(null);
  const [ready, setReady] = useState<Spot | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let finger = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const own = (e: Event) => box.current !== null && e.composedPath().includes(box.current);
    const down = (e: PointerEvent) => {
      if (!own(e)) finger = e.pointerType !== "mouse";
    };
    const click = (e: MouseEvent) => {
      // A button that was pressed may be gone from the box by now, but not from the path.
      if (own(e)) return;
      const selected = picked(from);
      if (selected && finger) return;
      const next = selected ?? pointed(e, from);
      if (!next || selected) mark(null);
      setSpot(next);
    };
    const selecting = () => {
      clearTimeout(timer);
      if (!finger) return;
      timer = setTimeout(() => {
        const next = picked(from);
        setReady(next);
        if (next) setSpot(null);
      }, 250);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      mark(null);
      setSpot(null);
      setReady(null);
    };
    const written = (e: Event) => setSpot((e as CustomEvent<Spot>).detail);
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("selectionchange", selecting);
    document.addEventListener("click", click);
    document.addEventListener("keydown", key);
    document.addEventListener(WRITTEN, written);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("selectionchange", selecting);
      document.removeEventListener("click", click);
      document.removeEventListener("keydown", key);
      document.removeEventListener(WRITTEN, written);
      mark(null);
    };
  }, [from]);
  if (!spot && !ready) return null;
  return createPortal(
    <div ref={box}>
      {ready && !spot && (
        <div className="mr-pickbar">
          <Button
            onClick={() => {
              setSpot(ready);
              setReady(null);
              // The menu of the phone goes away with the selection.
              window.getSelection()?.removeAllRanges();
            }}
          >
            {t("click.translate")}
          </Button>
        </div>
      )}
      {spot && (
        <Box
          key={`${spot.word} ${spot.sentence} ${to}`}
          {...props}
          spot={spot}
          onClose={() => {
            mark(null);
            setSpot(null);
          }}
        />
      )}
    </div>,
    document.body,
  );
};
