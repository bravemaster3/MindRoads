import {
  Form,
  Link,
  data,
  redirect,
  useActionData,
  useLoaderData,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from "react-router";
import { appsOf, dropApp } from "../../server/apps.ts";
import { hub } from "../../server/context.ts";
import { object, removedFrom } from "../../server/moderate.ts";
import { MAIL_CHOICES, chooseMail, mailChoices, type MailChoice } from "../../server/notices.ts";
import { cleanName, setName, sharedBy } from "../../server/sharing.ts";
import { alongWith } from "../../server/talk.ts";
import { Cards } from "../cards.tsx";
import { Empty } from "../layout.tsx";
import { askAccounts, cookiesOf, signedIn, textOf } from "../server.ts";
import { about, localeIn, useT } from "../words.ts";

export const loader = async (asked: LoaderFunctionArgs) => {
  const { email, profile } = await signedIn(asked);
  const cards = await sharedBy(asked.context.get(hub).db, profile.id);
  const { db } = asked.context.get(hub);
  const [mails, learning, gone, apps] = await Promise.all([
    mailChoices(db, profile.id),
    alongWith(db, profile.id),
    removedFrom(db, profile.id),
    appsOf(db, profile.id),
  ]);
  return { email, name: profile.name, cards, mails, learning, gone, apps };
};
export const action = async (asked: ActionFunctionArgs) => {
  const { profile } = await signedIn(asked);
  const form = await asked.request.formData();
  switch (textOf(form, "do")) {
    case "name": {
      const name = cleanName(textOf(form, "name"));
      if (!name) return data({ said: "badName" as const }, { status: 400 });
      await setName(asked.context.get(hub).db, profile.id, name);
      return { said: "saved" as const };
    }
    case "mails": {
      const wanted = Object.fromEntries(MAIL_CHOICES.map((m) => [m, form.has(m)]));
      await chooseMail(
        asked.context.get(hub).db,
        profile.id,
        wanted as Record<MailChoice, boolean>,
      );
      return { said: "saved" as const };
    }
    case "dropApp":
      await dropApp(asked.context.get(hub).db, profile.id, textOf(form, "app"));
      return { said: "saved" as const };
    case "object": {
      const { db } = asked.context.get(hub);
      await object(db, profile.id, textOf(form, "road"), textOf(form, "words"));
      return { said: "objected" as const };
    }
    case "leave": {
      const answer = await askAccounts(asked, "/sign-out", {});
      return redirect("/", { headers: cookiesOf(answer) });
    }
    case "delete": {
      if (!form.has("sure")) return data({ said: "notSure" as const }, { status: 400 });
      const answer = await askAccounts(asked, "/delete-user", {});
      // Somebody who signed in long ago has to prove again who they are.
      if (!answer.ok) return data({ said: "again" as const }, { status: 403 });
      return redirect("/", { headers: cookiesOf(answer) });
    }
    default:
      return data({ said: "badName" as const }, { status: 400 });
  }
};
export const meta: MetaFunction = ({ matches }) => about(localeIn(matches).t("hub.account"));

export default function Account() {
  const { t, locale } = useT();
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const { email, name, cards, mails, learning, gone, apps } = useLoaderData<typeof loader>();
  const said = useActionData<typeof action>()?.said;
  return (
    <div className="hub-page hub-narrow">
      <h1>{t("hub.account")}</h1>
      <p>{t("hub.signedInAs", { email })}</p>
      {said && (
        <p role="status" className="hub-note">
          {t(`hub.said.${said}`)}
        </p>
      )}
      <Form method="post" className="hub-form">
        <label htmlFor="name">{t("hub.name")}</label>
        <input
          id="name"
          name="name"
          defaultValue={name ?? ""}
          minLength={2}
          maxLength={60}
          required
        />
        <small>{t("hub.nameNote")}</small>
        <button className="mr-button" data-kind="primary" name="do" value="name">
          {t("hub.save")}
        </button>
      </Form>
      <h2>{t("hub.mails")}</h2>
      <Form method="post" className="hub-form">
        {MAIL_CHOICES.map((m) => (
          <label key={m} className="hub-check">
            <input type="checkbox" name={m} defaultChecked={mails[m]} /> {t(`hub.mails.${m}`)}
          </label>
        ))}
        <button className="mr-button" data-kind="secondary" name="do" value="mails">
          {t("hub.save")}
        </button>
      </Form>
      <h2>{t("hub.apps")}</h2>
      <div className="hub-panel">
        {apps.length === 0 && <p>{t("hub.appsNone")}</p>}
        {apps.map((a) => (
          <Form method="post" key={a.id} className="hub-along">
            <input type="hidden" name="app" value={a.id} />
            <p>{a.name}</p>
            <small>{t("hub.appUsed", { date: date.format(new Date(a.used)) })}</small>
            <button className="mr-button" data-kind="secondary" name="do" value="dropApp">
              {t("hub.appDrop")}
            </button>
          </Form>
        ))}
      </div>
      {gone.length > 0 && <h2>{t("hub.removedYours")}</h2>}
      {gone.map((r) => (
        <Form method="post" key={r.id} className="hub-form hub-change">
          <h3>{r.title}</h3>
          <p className="hub-said">{t("hub.why", { reason: r.reason })}</p>
          {r.objection ? (
            <p>{t("hub.objected")}</p>
          ) : (
            <>
              <input type="hidden" name="road" value={r.id} />
              <label>
                {t("hub.object")}
                <textarea name="words" rows={3} maxLength={2000} required />
              </label>
              <button className="mr-button" data-kind="secondary" name="do" value="object">
                {t("hub.objectSend")}
              </button>
            </>
          )}
        </Form>
      ))}
      {learning.length > 0 && <h2>{t("hub.learning")}</h2>}
      {learning.length > 0 && (
        <ul className="hub-list">
          {learning.map((r) => (
            <li key={r.id}>
              <Link to={`/road/${r.id}`}>{r.title}</Link>
            </li>
          ))}
        </ul>
      )}
      <h2>{t("hub.yours")}</h2>
      {cards.length > 0 ? <Cards cards={cards} /> : <Empty>{t("hub.yoursNone")}</Empty>}
      <h2>{t("hub.data")}</h2>
      <div className="hub-panel">
        <p>
          <a href="/account/data" download="mindroads-account.json">
            {t("hub.download")}
          </a>
        </p>
        <Form method="post">
          <button className="mr-button" data-kind="secondary" name="do" value="leave">
            {t("hub.leave")}
          </button>
        </Form>
        <details>
          <summary>{t("hub.delete")}</summary>
          <p>{t("hub.deleteNote")}</p>
          <Form method="post" className="hub-form">
            <label className="hub-check">
              <input type="checkbox" name="sure" required /> {t("hub.deleteSure")}
            </label>
            <button className="mr-button" data-kind="secondary" name="do" value="delete">
              {t("hub.deleteNow")}
            </button>
          </Form>
        </details>
      </div>
    </div>
  );
}
