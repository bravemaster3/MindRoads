import { useEffect } from "react";
import { Form, Link, useLocation } from "react-router";
import type { Comment, Thread } from "../server/talk.ts";
import { useT } from "./words.ts";

/** Questions and replies under a lesson. The forms also work before the scripts are there. */
export const Talk = ({
  threads,
  road,
  me,
  named,
  keeper,
  version,
  problem,
}: {
  threads: readonly Thread[];
  road: string;
  /** The profile of the reader, when signed in. */
  me: string | null;
  named: boolean;
  keeper: string;
  version: number;
  problem: string | null;
}) => {
  const { t, locale } = useT();
  const { hash } = useLocation();
  // The server knew nothing about the part behind the #, and the lesson above grew since.
  useEffect(() => {
    if (hash.startsWith("#c-")) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const name = !named && (
    <label>
      {t("hub.name")}
      <input name="name" minLength={2} maxLength={60} required />
    </label>
  );
  const one = (c: Comment, thread: Thread) => {
    const solved = thread.solvedBy === c.id;
    return (
      <div className="hub-comment" id={`c-${c.id}`} data-solved={solved}>
        <p className="hub-facts">
          <strong>{c.author ?? t("hub.nobody")}</strong> · {date.format(new Date(c.date))}
          {c.number !== version && ` · ${t("hub.aboutVersion", { number: c.number })}`}
        </p>
        {solved && <p className="hub-solved">✓ {t("hub.solved")}</p>}
        {c.gone ? (
          <p>
            <em>{t(c.gone === "author" ? "hub.goneAuthor" : "hub.goneModerator")}</em>
          </p>
        ) : (
          <>
            <p className="hub-said">{c.body}</p>
            <Form method="post" preventScrollReset className="hub-row hub-small">
              <input type="hidden" name="comment" value={c.id} />
              {c !== thread && !solved && me && [thread.authorId, keeper].includes(me) && (
                <button name="do" value="solve">
                  {t("hub.solve")}
                </button>
              )}
              {c.authorId === me && (
                <button name="do" value="takeBack">
                  {t("hub.takeBack")}
                </button>
              )}
              <Link to={`/road/${road}/report?comment=${c.id}`}>{t("hub.flag")}</Link>
            </Form>
          </>
        )}
      </div>
    );
  };
  return (
    <section className="hub-talk" id="talk" aria-labelledby="talk-title">
      <h2 id="talk-title">{t("hub.talk")}</h2>
      {problem && (
        <p role="alert" className="hub-note">
          {problem}
        </p>
      )}
      {threads.length === 0 && <p>{t("hub.talkNone")}</p>}
      {me ? (
        <Form method="post" preventScrollReset className="hub-form" key={`ask-${threads.length}`}>
          {name}
          <label htmlFor="ask">{t("hub.ask")}</label>
          <textarea id="ask" name="body" rows={3} maxLength={4000} required />
          <button className="mr-button" data-kind="primary" name="do" value="say">
            {t("hub.askSend")}
          </button>
        </Form>
      ) : (
        <p>
          <Link to="/sign-in">{t("hub.askSignIn")}</Link>
        </p>
      )}
      <ul>
        {threads.map((thread) => (
          <li key={thread.id}>
            {one(thread, thread)}
            {thread.replies.length > 0 && (
              <ul>
                {thread.replies.map((r) => (
                  <li key={r.id}>{one(r, thread)}</li>
                ))}
              </ul>
            )}
            {me && !thread.gone && (
              <details key={`reply-${thread.replies.length}`}>
                <summary>{t("hub.reply")}</summary>
                <Form method="post" preventScrollReset className="hub-form">
                  {name}
                  <input type="hidden" name="thread" value={thread.id} />
                  <label>
                    {t("hub.replyTo", { name: thread.author ?? t("hub.nobody") })}
                    <textarea name="body" rows={3} maxLength={4000} required />
                  </label>
                  <button className="mr-button" data-kind="primary" name="do" value="say">
                    {t("hub.send")}
                  </button>
                </Form>
              </details>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
};
