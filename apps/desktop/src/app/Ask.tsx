import {
  LONGEST_WISH,
  UnreadableError,
  dropMaterial,
  linksIn,
  listedLinks,
  readFile,
  readLink,
  textMaterial,
  type Material,
  type Offer,
  type Project,
} from "@mindroads/engine";
import { newId, type Id } from "@mindroads/format";
import { patient, pdfWorker, READABLE_FILES } from "@mindroads/retrieval";
import { Button, Info, Notice } from "@mindroads/ui";
import pdfWorkerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { useId, useRef, useState, type ReactNode } from "react";
import { pageFetcher } from "../host.ts";
import { useT } from "../i18n.tsx";
import { holdFile } from "./files.ts";
import { edit } from "./maker.ts";

pdfWorker.url = pdfWorkerUrl;

/** A pasted text with more addresses than this is a page of a site, and not a request. */
const MOST_LINKS = 3;
/** So many files behind a link are chosen at first. On most pages the newest stand on top. */
const FIRST_FILES = 6;
const MOST_FILES = 12;
/** Old exams to practise with cost no time of the model. */
const MOST_PAPERS = 80;
const NONE: ReadonlySet<string> = new Set();
const LARGEST_FILE = 40_000_000;
type Read = Material | "busy" | "left" | { failed: UnreadableError["reason"] };
type Opened = { read: Read; offers: Offer[] };
interface OwnFile {
  id: Id;
  name: string;
  read: Read;
}
const isMaterial = (x: Read | undefined): x is Material => typeof x === "object" && "text" in x;
/** Of a file, once it was read. */
export const textOf = ({ read }: OwnFile): string[] => (isMaterial(read) ? [read.text] : []);
const fetcher = patient(pageFetcher);
/** The same, for who wants more from a file than its words. */
const holding: typeof fetcher = {
  ...fetcher,
  ...(fetcher.fetchFile
    ? {
        fetchFile: async (url: string, signal?: AbortSignal) => {
          const bytes = await fetcher.fetchFile!(url, signal);
          holdFile(url, bytes);
          return bytes;
        },
      }
    : {}),
};
const failedWith = (error: unknown): Read => ({
  failed: error instanceof UnreadableError ? error.reason : "missing",
});

/** What somebody types, pastes or uploads, with the pages behind its links and their files. */
export const useAsk = (
  first = "",
  { holds = false, have = NONE }: { holds?: boolean; have?: ReadonlySet<string> } = {},
) => {
  const [begin, most] = holds ? [MOST_PAPERS, MOST_PAPERS] : [FIRST_FILES, MOST_FILES];
  /** From a pasted list of links. The words of that list are no text to work from. */
  const [listed, setListed] = useState<Offer[]>([]);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const [text, setText] = useState(first);
  const [pasted, setPasted] = useState<Material[]>([]);
  const [files, setFiles] = useState<OwnFile[]>([]);
  const [pages, setPages] = useState<Record<string, Read>>({});
  const [offers, setOffers] = useState<Record<string, Offer[]>>({});
  /** What the learner said about a file behind a link. The first ones are chosen without it. */
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  /** The same page is asked for once, also when the button comes right after the paste. */
  const asked = useRef(new Map<string, Promise<Opened>>());
  const [sending, setSending] = useState(false);
  const read = (url: string, called?: string): Promise<Opened> => {
    const known = asked.current.get(url);
    if (known) return known;
    setPages((all) => ({ ...all, [url]: "busy" }));
    // One after the other: a site gives its files for free, and nobody should take many at once.
    const turn = queue.current.then(() => readLink(holds ? holding : fetcher, url, called));
    queue.current = turn.catch(() => undefined);
    const answer = turn.then(
      ({ material, offers: found }): Opened => ({ read: material, offers: found }),
      (error: unknown): Opened => {
        // The next try asks again.
        asked.current.delete(url);
        return { read: failedWith(error), offers: [] };
      },
    );
    asked.current.set(url, answer);
    void answer.then((x) => {
      setPages((all) => (all[url] === "left" ? all : { ...all, [url]: x.read }));
      if (x.offers.length) setOffers((all) => ({ ...all, [url]: x.offers }));
    });
    return answer;
  };
  const chosenOf = (found: readonly Offer[]) =>
    found.filter((x, i) => ticks[x.url] ?? (i < begin && !have.has(x.url)));
  const links = [
    ...new Set([
      ...linksIn(text),
      ...listed.map((x) => x.url),
      ...pasted.map((m) => linksIn(m.text)).flatMap((x) => (x.length > MOST_LINKS ? [] : x)),
    ]),
  ];
  const wantedLinks = links.filter((url) => pages[url] !== "left");
  const chosen = [
    ...new Map(
      wantedLinks.flatMap((url) => chosenOf(offers[url] ?? [])).map((x) => [x.url, x]),
    ).values(),
  ].filter((x) => !links.includes(x.url));
  return {
    text,
    setText,
    pasted,
    listed,
    most,
    have,
    files,
    links,
    pages,
    offers,
    chosen,
    sending,
    empty: !text.trim() && pasted.length === 0 && listed.length === 0 && files.length === 0,
    look: (words: string) => void linksIn(words).forEach((url) => void (pages[url] ?? read(url))),
    paste: (words: string) => {
      const list = listedLinks(words);
      if (list.length > 0) {
        const fresh = list.filter((x) => !have.has(x.url) && !links.includes(x.url));
        setListed((all) => [...all, ...fresh]);
        fresh.forEach((x) => void read(x.url, x.title));
        return;
      }
      setPasted((all) => [...all, textMaterial(words)]);
      const found = linksIn(words);
      if (found.length <= MOST_LINKS) found.forEach((url) => void (pages[url] ?? read(url)));
    },
    dropPasted: (id: Id) => setPasted((all) => all.filter((m) => m.id !== id)),
    upload: (given: readonly File[]) => {
      for (const file of given) {
        const id = newId();
        setFiles((all) => [...all, { id, name: file.name, read: "busy" }]);
        const answer =
          file.size > LARGEST_FILE
            ? Promise.reject<Material>(new UnreadableError("kind"))
            : file.arrayBuffer().then(async (x) => {
                const bytes = new Uint8Array(x);
                const material = await readFile(file.name, bytes);
                if (holds) holdFile(material.id, bytes);
                return material;
              });
        void answer
          .catch(failedWith)
          .then((x) => setFiles((all) => all.map((f) => (f.id === id ? { ...f, read: x } : f))));
      }
    },
    dropFile: (id: Id) => setFiles((all) => all.filter((f) => f.id !== id)),
    tick: (url: string, on: boolean) => {
      setTicks((all) => ({ ...all, [url]: on }));
      if (on && pages[url] === "left")
        setPages(({ [url]: _, ...all }) => {
          asked.current.delete(url);
          return all;
        });
    },
    leave: (url: string) => {
      setPages((all) => ({ ...all, [url]: "left" }));
      setTicks((all) => ({ ...all, [url]: false }));
    },
    again: (url: string) =>
      void read(url, [...chosen, ...listed].find((x) => x.url === url)?.title),
    clear: () => {
      setText("");
      setPasted([]);
      setListed([]);
      setFiles([]);
    },
    /** Everything read, or null when the learner first has to say what to do about a page. */
    collect: async (): Promise<Material[] | null> => {
      if (files.some((f) => !isMaterial(f.read))) return null;
      setSending(true);
      try {
        const all = await Promise.all(wantedLinks.map((url) => read(url)));
        const wanted = new Map(all.flatMap((x) => chosenOf(x.offers)).map((x) => [x.url, x]));
        for (const { url, title } of wanted.values())
          if (!links.includes(url)) all.push(await read(url, title));
        const found = all.map((x) => x.read);
        return found.every(isMaterial)
          ? [...pasted, ...files.map((f) => f.read).filter(isMaterial), ...found]
          : null;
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
            : t(m.file ? "give.file" : "give.text", { words })}
          {m.cut && ` ${t("give.cut")}`}
        </small>
      </p>
      <details>
        <summary>
          {m.points
            ? t("give.points", { count: m.points.length })
            : m.asked
              ? t("give.asked", { count: m.asked.length })
              : t("give.look")}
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
        ) : m.asked ? (
          <ol>
            {m.asked.map((x) => (
              <li key={x.at} value={x.at + 1}>
                {x.tests}
                <small>{x.area}</small>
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

/** The files that a page links to. Which ones are read is up to the learner. */
const Offers = ({ ask, url }: { ask: Asking; url: string }) => {
  const { t } = useT();
  const found = ask.offers[url];
  if (!found) return null;
  const isChosen = (x: Offer) => ask.chosen.some((y) => y.url === x.url);
  const count = found.filter(isChosen).length;
  return (
    <fieldset className="mr-offers" disabled={ask.sending}>
      <legend>{t("give.files", { count: found.length })}</legend>
      <p className="mr-note">{t("give.filesHow", { count, most: ask.most })}</p>
      <div>
        {found.map((x) => (
          <label key={x.url}>
            <input
              type="checkbox"
              checked={isChosen(x)}
              disabled={!isChosen(x) && ask.chosen.length >= ask.most}
              onChange={(e) => ask.tick(x.url, e.target.checked)}
            />
            <span>
              {x.title}
              {ask.pages[x.url] === "busy" && <small>{t("give.reading")}</small>}
              {isMaterial(ask.pages[x.url]) && <small>{t("give.done")}</small>}
              {ask.have.has(x.url) && <small>{t("give.have")}</small>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
};

/** The box for a wish. Links in it are read at once, so that nothing is guessed from an address. */
export const AskBox = ({
  ask,
  label,
  placeholder,
  about,
}: {
  ask: Asking;
  label: string;
  placeholder?: string;
  /** What this box is for, behind the "i". */
  about?: ReactNode;
}) => {
  const { t } = useT();
  const id = useId();
  const { text, pasted, files, links, pages, chosen } = ask;
  const picker = useRef<HTMLInputElement>(null);
  const good = links.flatMap((url) => (isMaterial(pages[url]) ? [pages[url]] : []));
  return (
    <div className="mr-askbox">
      <div className="mr-field">
        <span className="mr-headed">
          <label htmlFor={id}>{label}</label>
          <Info label={t("info.open")}>
            {about && <>{about} </>}
            {t("give.how")}
          </Info>
        </span>
        <span className="mr-boxed">
          <textarea
            id={id}
            rows={2}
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
              const { selectionStart, selectionEnd } = e.currentTarget;
              const room = LONGEST_WISH - text.length + (selectionEnd - selectionStart);
              // What fits is part of the request. Only what does not is a text to work from.
              if (words.length <= room && listedLinks(words).length === 0) return;
              e.preventDefault();
              ask.paste(words);
            }}
          />
          <button
            type="button"
            className="mr-clip"
            aria-label={t("give.upload")}
            title={t("give.upload")}
            onClick={() => picker.current?.click()}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M20 11.5l-8.2 8.2a5 5 0 0 1-7.1-7.1l8.6-8.6a3.4 3.4 0 0 1 4.8 4.8l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.7-7.7"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </span>
        <input
          ref={picker}
          type="file"
          hidden
          multiple
          accept={READABLE_FILES}
          onChange={(e) => {
            ask.upload([...(e.target.files ?? [])]);
            // The same file can then be chosen once more.
            e.target.value = "";
          }}
        />
      </div>
      <div role="status">
        {(links.some((url) => pages[url] === "busy") || files.some((f) => f.read === "busy")) && (
          <p>{t("give.reading")}</p>
        )}
        {ask.listed.length > 0 && (
          <p>
            {t("give.filesNow", {
              number: ask.listed.filter((x) => isMaterial(pages[x.url])).length,
              total: ask.listed.length,
            })}
          </p>
        )}
        {ask.sending && chosen.length > 0 && (
          <p>
            {t("give.filesNow", {
              number: chosen.filter((x) => isMaterial(pages[x.url])).length,
              total: chosen.length,
            })}
          </p>
        )}
        {(pasted.length > 0 || good.length > 0 || files.some((f) => isMaterial(f.read))) && (
          <ul className="mr-given">
            {good.map((m) => (
              <Given key={m.url} material={m} />
            ))}
            {pasted.map((m) => (
              <Given key={m.id} material={m} onDrop={() => ask.dropPasted(m.id)} />
            ))}
            {files.map(
              (f) =>
                isMaterial(f.read) && (
                  <Given key={f.id} material={f.read} onDrop={() => ask.dropFile(f.id)} />
                ),
            )}
          </ul>
        )}
      </div>
      {links.map((url) => (
        <Offers key={url} ask={ask} url={url} />
      ))}
      {files.map(
        ({ id, name, read }) =>
          typeof read === "object" &&
          "failed" in read && (
            <Notice key={id} tone="warning">
              <p className="mr-given-url">{name}</p>
              <p>{t(`give.failed.${read.failed}`)}</p>
              <div className="mr-sheet-actions">
                <Button onClick={() => ask.dropFile(id)}>{t("give.withoutFile")}</Button>
              </div>
            </Notice>
          ),
      )}
      {[...links, ...chosen.map((x) => x.url)].map((url) => {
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
  about?: ReactNode;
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
      {!!project.exam?.points.length && (
        <details className="mr-exam">
          <summary>{t("give.exam")}</summary>
          <ol>
            {project.exam.points.map((x) => (
              <li key={x.text}>
                {x.text} <small>{t("give.times", { count: x.asked.length })}</small>
              </li>
            ))}
          </ol>
        </details>
      )}
    </>
  );
};
