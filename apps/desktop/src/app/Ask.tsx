import {
  LONGEST_WISH,
  UnreadableError,
  dropMaterial,
  linksIn,
  readLink,
  textMaterial,
  type Material,
  type Project,
} from "@mindroads/engine";
import type { Id } from "@mindroads/format";
import { patient } from "@mindroads/retrieval";
import { Button, Notice } from "@mindroads/ui";
import { useRef, useState, type ReactNode } from "react";
import { pageFetcher } from "../host.ts";
import { useT } from "../i18n.tsx";
import { edit } from "./maker.ts";

/** From here on a pasted text is something to work from, and not a wish. */
const LONG_PASTE = 800;
type Read = Material | "busy" | "left" | { failed: UnreadableError["reason"] };
const isMaterial = (x: Read | undefined): x is Material => typeof x === "object" && "text" in x;
const fetcher = patient(pageFetcher);

/** What somebody types or pastes, with the pages behind its links. */
export const useAsk = (first = "") => {
  const [text, setText] = useState(first);
  const [pasted, setPasted] = useState<Material[]>([]);
  const [pages, setPages] = useState<Record<string, Read>>({});
  /** The same page is asked for once, also when the button comes right after the paste. */
  const asked = useRef(new Map<string, Promise<Read>>());
  const [sending, setSending] = useState(false);
  const read = (url: string): Promise<Read> => {
    const known = asked.current.get(url);
    if (known) return known;
    setPages((all) => ({ ...all, [url]: "busy" }));
    const answer = readLink(fetcher, url).catch((error: unknown): Read => {
      // The next try asks again.
      asked.current.delete(url);
      return { failed: error instanceof UnreadableError ? error.reason : "missing" };
    });
    asked.current.set(url, answer);
    void answer.then((x) => setPages((all) => (all[url] === "left" ? all : { ...all, [url]: x })));
    return answer;
  };
  const links = linksIn(text);
  return {
    text,
    setText,
    pasted,
    links,
    pages,
    sending,
    empty: !text.trim() && pasted.length === 0,
    look: (words: string) => void linksIn(words).forEach((url) => void (pages[url] ?? read(url))),
    paste: (words: string) => setPasted((all) => [...all, textMaterial(words)]),
    dropPasted: (id: Id) => setPasted((all) => all.filter((m) => m.id !== id)),
    leave: (url: string) => setPages((all) => ({ ...all, [url]: "left" })),
    again: (url: string) => void read(url),
    clear: () => {
      setText("");
      setPasted([]);
    },
    /** Everything read, or null when the learner first has to say what to do about a page. */
    collect: async (): Promise<Material[] | null> => {
      setSending(true);
      try {
        const wanted = links.filter((url) => pages[url] !== "left");
        const all = await Promise.all(wanted.map(read));
        return all.every(isMaterial) ? [...pasted, ...all] : null;
      } finally {
        setSending(false);
      }
    },
  };
};
export type Asking = ReturnType<typeof useAsk>;

const Given = ({ material: m, onDrop }: { material: Material; onDrop?: () => void }) => {
  const { t, locale } = useT();
  const words = (m.text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0).toLocaleString(locale);
  return (
    <li>
      <p>
        <strong>{m.title}</strong>
        <small>
          {m.url
            ? t("give.page", { site: new URL(m.url).hostname, words })
            : t("give.text", { words })}
          {m.cut && ` ${t("give.cut")}`}
        </small>
      </p>
      <details>
        <summary>
          {m.points ? t("give.points", { count: m.points.length }) : t("give.look")}
        </summary>
        {m.points ? (
          <ol>
            {m.points.map((x) => (
              <li key={x.text}>
                {x.text}
                {x.quote.toLowerCase() !== x.text.toLowerCase() && <small>“{x.quote}”</small>}
              </li>
            ))}
          </ol>
        ) : (
          <div className="mr-given-text" tabIndex={0} role="region" aria-label={m.title}>
            {m.text}
          </div>
        )}
      </details>
      {onDrop && (
        <button
          type="button"
          className="mr-link"
          aria-label={t("links.removeOne", { title: m.title })}
          onClick={onDrop}
        >
          {t("links.remove")}
        </button>
      )}
    </li>
  );
};

/** The box for a wish. Links in it are read at once, so that nothing is guessed from an address. */
export const AskBox = ({
  ask,
  label,
  placeholder,
}: {
  ask: Asking;
  label: string;
  placeholder?: string;
}) => {
  const { t } = useT();
  const { text, pasted, links, pages } = ask;
  const good = links.flatMap((url) => (isMaterial(pages[url]) ? [pages[url]] : []));
  return (
    <div className="mr-askbox">
      <label className="mr-field">
        {label}
        <textarea
          rows={3}
          maxLength={LONGEST_WISH}
          value={text}
          placeholder={placeholder}
          onChange={(e) => {
            ask.setText(e.target.value);
            // An address that is still being typed has nothing behind it.
            const { data } = e.nativeEvent as InputEvent;
            if (!data || /\s/.test(data)) ask.look(e.target.value);
          }}
          onBlur={() => ask.look(text)}
          onPaste={(e) => {
            const words = e.clipboardData.getData("text/plain");
            if (words.trim().length < LONG_PASTE) return;
            e.preventDefault();
            ask.paste(words);
          }}
        />
      </label>
      <p className="mr-note">{t("give.how")}</p>
      <div role="status">
        {links.some((url) => pages[url] === "busy") && <p>{t("give.reading")}</p>}
        {(pasted.length > 0 || good.length > 0) && (
          <ul className="mr-given">
            {good.map((m) => (
              <Given key={m.url} material={m} />
            ))}
            {pasted.map((m) => (
              <Given key={m.id} material={m} onDrop={() => ask.dropPasted(m.id)} />
            ))}
          </ul>
        )}
      </div>
      {links.map((url) => {
        const page = pages[url];
        if (typeof page !== "object" || !("failed" in page)) return null;
        return (
          <Notice key={url} tone="warning">
            <p className="mr-given-url">{url}</p>
            <p>
              {t(`give.failed.${page.failed}`)} {t("give.instead")}
            </p>
            <div className="mr-sheet-actions">
              <Button onClick={() => ask.again(url)}>{t("make.again")}</Button>
              <Button onClick={() => ask.leave(url)}>{t("give.without")}</Button>
            </div>
          </Notice>
        );
      })}
    </div>
  );
};

/** The box and its button. The wish goes out only when every page in it was read. */
export const AskForm = ({
  ask,
  onSend,
  submit,
  keeps = false,
  kind = "primary",
  children,
  ...box
}: {
  ask: Asking;
  label: string;
  placeholder?: string;
  submit: string;
  /** The words stay in the box until the learner is done with what comes of them. */
  keeps?: boolean;
  kind?: "primary" | "plain";
  onSend: (words: string, given: Material[]) => void;
  children?: ReactNode;
}) => {
  const { t } = useT();
  return (
    <form
      className="mr-askform"
      onSubmit={(e) => {
        e.preventDefault();
        void ask.collect().then((given) => {
          if (!given) return;
          const words = ask.text.trim() || t("give.use");
          if (!keeps) ask.clear();
          onSend(words, given);
        });
      }}
    >
      <AskBox ask={ask} {...box} />
      <div className="mr-sheet-actions">
        <Button
          type="submit"
          {...(kind === "primary" ? { kind } : {})}
          disabled={ask.sending || ask.empty}
        >
          {submit}
        </Button>
        {children}
      </div>
    </form>
  );
};

/** What the learner gave before, and what the model found in it. */
export const GivenList = ({ project }: { project: Project }) => {
  const { t } = useT();
  if (project.materials.length === 0) return null;
  return (
    <>
      <h3>{t("give.title")}</h3>
      <ul className="mr-given">
        {project.materials.map((m) => (
          <Given
            key={m.id}
            material={m}
            onDrop={() => void edit(project.id, (p) => dropMaterial(p, m.id))}
          />
        ))}
      </ul>
    </>
  );
};
