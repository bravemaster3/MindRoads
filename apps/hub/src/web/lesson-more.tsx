import { Form, Link, useLocation } from "react-router";
import type { Wish } from "../server/wishes.ts";
import { useT } from "./words.ts";

/** At the end of a lesson: its questions from old exams. */
export const LessonExams = ({ to, count }: { to: string; count: number }) => {
  const { t } = useT();
  if (count === 0) return null;
  return (
    <section className="hub-test">
      <h2>{t("lessonExam.title")}</h2>
      <p>{t("lessonExam.have", { count })}</p>
      <Link className="mr-button" data-kind="primary" to={to}>
        {t("lessonExam.open")}
      </Link>
    </section>
  );
};

/** A comment in plain words, for readers who would not write the new text themselves. */
export const Wishes = ({
  wishes,
  me,
  keeps,
  named,
  problem,
  whole = false,
}: {
  wishes: readonly Wish[];
  me: boolean;
  /** The reader looks after this roadmap. */
  keeps: boolean;
  named: boolean;
  problem: string | null;
  /** On the page of a roadmap, and not under a lesson. */
  whole?: boolean;
}) => {
  const { t, locale } = useT();
  const { pathname } = useLocation();
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  if (keeps && wishes.length === 0) return null;
  return (
    <section className="hub-talk" id="wishes" aria-labelledby="wishes-title">
      <h2 id="wishes-title">{t(keeps ? "hub.wish.own" : whole ? "hub.wish.whole" : "hub.wish")}</h2>
      <p>{t(keeps ? "hub.wish.ownNote" : "hub.wish.what")}</p>
      {problem && (
        <p role="alert" className="hub-note">
          {problem}
        </p>
      )}
      {!keeps &&
        (me ? (
          <Form method="post" preventScrollReset className="hub-form" key={wishes.length}>
            {!named && (
              <label>
                {t("hub.name")}
                <input name="name" minLength={2} maxLength={60} required />
              </label>
            )}
            <label htmlFor="wish">{t(whole ? "hub.wish.labelWhole" : "hub.wish.label")}</label>
            <textarea id="wish" name="body" rows={3} maxLength={2000} required />
            <button className="mr-button" data-kind="primary" name="do" value="wish">
              {t("hub.wish.send")}
            </button>
          </Form>
        ) : (
          <p>
            <Link to={`/sign-in?${new URLSearchParams({ next: `${pathname}#wishes` })}`}>
              {t(whole ? "hub.wish.signInWhole" : "hub.wish.signIn")}
            </Link>
          </p>
        ))}
      {wishes.length > 0 && (
        <ul>
          {wishes.map((w) => (
            <li key={w.id}>
              <div className="hub-comment">
                <p className="hub-facts">
                  <strong>{w.author ?? t("hub.nobody")}</strong> · {date.format(new Date(w.date))} ·{" "}
                  {t(`hub.wish.${w.state}`)}
                </p>
                <p className="hub-said">{w.body}</p>
                {keeps
                  ? w.state === "open" && (
                      <Form method="post" preventScrollReset className="hub-row hub-small">
                        <input type="hidden" name="wish" value={w.id} />
                        <button name="do" value="wishDone">
                          {t("wish.done")}
                        </button>
                        <button name="do" value="wishDeclined">
                          {t(whole ? "wish.leaveWhole" : "wish.leave")}
                        </button>
                      </Form>
                    )
                  : w.state === "open" && (
                      <>
                        <p className="hub-facts">{t("hub.wish.sent")}</p>
                        <Form method="post" preventScrollReset className="hub-row hub-small">
                          <input type="hidden" name="wish" value={w.id} />
                          <button name="do" value="wishDrop">
                            {t("hub.wish.drop")}
                          </button>
                        </Form>
                      </>
                    )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
