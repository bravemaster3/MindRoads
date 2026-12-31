import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { mark, picked, pointed, type Spot } from "./pick.ts";

/** A word that somebody wrote instead of clicking, for the box of the open lesson. */
export const WRITTEN = "mr-written-word";
/** Below this width the box is a sheet at the bottom of the screen, as in renderers.css. */
const PHONE = "(max-width: 600px)";

/** What the reader points at now, and what is selected with a finger and waits for the button. */
export const useSpot = (from: string, box: RefObject<HTMLElement | null>) => {
  const [spot, setSpot] = useState<Spot | null>(null);
  const [ready, setReady] = useState<Spot | null>(null);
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
  }, [from, box]);
  return {
    spot,
    ready,
    take: () => {
      setSpot(ready);
      setReady(null);
      // The menu of the phone goes away with the selection.
      window.getSelection()?.removeAllRanges();
    },
    close: () => {
      mark(null);
      setSpot(null);
    },
  };
};

/** For the element of the box. On a phone it moves the page, so that the word stays in sight. */
export const useSheet = (spot: Spot) => {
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
  return sheet;
};
export const placed = (spot: Spot) =>
  ({
    // Also when the window becomes narrower while the box is open.
    "--left": `min(${spot.left}px, 100% - 12px - min(22rem, 100% - 24px))`,
    "--top": `${spot.top}px`,
  }) as CSSProperties;

/** As in packages/retrieval, which this package does not know. */
interface Word {
  expression: string;
  base?: string;
  words: string[];
  language: string;
  source: string;
  url: string;
}
interface Answer {
  whole: Word | null;
  parts: Word[];
}
type Say = (key: Key, values?: Record<string, string>) => string;
type Key =
  "click.form" | "click.english" | "click.parts" | "click.none" | "click.from" | "click.licence";

const Meaning = ({
  word,
  wanted,
  say,
  locale,
}: {
  word: Word;
  wanted: string;
  say: Say;
  locale: string;
}) => {
  const language = new Intl.DisplayNames([locale], { type: "language" }).of(wanted) ?? wanted;
  return (
    <>
      {word.base && <small>{say("click.form", { base: word.base })}</small>}
      {word.language !== new Intl.Locale(wanted).language && (
        <small>{say("click.english", { language })}</small>
      )}
      <p className="mr-meaning" lang={word.language} dir="auto">
        {word.words.join("; ")}
      </p>
    </>
  );
};

/** What the dictionaries have for a word, or for its two halves. */
export const InDictionary = ({
  answer: { whole, parts },
  from,
  to,
  say,
  locale,
}: {
  answer: Answer;
  from: string;
  to: string;
  say: Say;
  locale: string;
}) => {
  if (whole) return <Meaning word={whole} wanted={to} say={say} locale={locale} />;
  if (parts.length === 0) return <p>{say("click.none")}</p>;
  return (
    <>
      <small>{say("click.parts")}</small>
      <ul>
        {parts.map((x) => (
          <li key={x.expression}>
            <strong lang={from}>{x.expression}</strong>
            <Meaning word={x} wanted={to} say={say} locale={locale} />
          </li>
        ))}
      </ul>
    </>
  );
};
export const FromDictionary = ({ answer, say }: { answer: Answer; say: Say }) => {
  const source = answer.whole ?? answer.parts[0];
  return source ? (
    <small>
      {say("click.from", { source: source.source })}{" "}
      <a href={source.url} target="_blank" rel="noreferrer">
        {say("click.licence")}
      </a>{" "}
      (CC BY-SA)
    </small>
  ) : null;
};
