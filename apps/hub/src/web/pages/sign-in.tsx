import {
  Form,
  Link,
  data,
  redirect,
  useActionData,
  useLoaderData,
  useNavigation,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from "react-router";
import type { MessageKey } from "@mindroads/i18n";
import { z } from "zod";
import { LINK_MINUTES } from "../../server/auth.ts";
import { hub } from "../../server/context.ts";
import { Logo, Metro } from "../layout.tsx";
import { askAccounts, cookiesOf, nextOf, personOf, textOf } from "../server.ts";
import { about, localeIn, useT } from "../words.ts";

export const loader = async (asked: LoaderFunctionArgs) => {
  if (await personOf(asked)) return redirect(nextOf(asked.request));
  const { accounts } = asked.context.get(hub);
  return {
    methods: accounts.methods,
    minutes: LINK_MINUTES,
    error: new URL(asked.request.url).searchParams.get("error"),
  };
};
export const action = async (asked: ActionFunctionArgs) => {
  const form = await asked.request.formData();
  // 16 is the age at which one may have an account here (SPEC 9.7).
  if (!form.has("age")) return data({ state: "wrong" as const }, { status: 400 });
  const provider = textOf(form, "with");
  if (provider === "google" || provider === "github") {
    const answer = await askAccounts(asked, "/sign-in/social", {
      provider,
      callbackURL: nextOf(asked.request),
      errorCallbackURL: "/sign-in",
      disableRedirect: true,
    });
    const { url } = answer.ok ? ((await answer.json()) as { url?: string }) : {};
    if (!url) return data({ state: "failed" as const }, { status: 502 });
    return redirect(url, { headers: cookiesOf(answer) });
  }
  const email = z.email().max(200).safeParse(textOf(form, "email"));
  if (!email.success) return data({ state: "wrong" as const }, { status: 400 });
  const answer = await askAccounts(asked, "/sign-in/magic-link", {
    email: email.data,
    callbackURL: nextOf(asked.request),
  });
  if (answer.status === 429) return data({ state: "slow" as const }, { status: 429 });
  if (!answer.ok) return data({ state: "failed" as const }, { status: 502 });
  return { state: "sent" as const };
};
export const meta: MetaFunction = ({ matches }) => about(localeIn(matches).t("hub.signIn"));

/** What the accounts put into the address when it did not work. */
const ERRORS: Record<string, MessageKey> = {
  INVALID_TOKEN: "hub.signIn.old",
  EXPIRED_TOKEN: "hub.signIn.old",
  unable_to_get_user_info: "hub.signIn.noEmail",
  email_not_found: "hub.signIn.noEmail",
};

export default function SignIn() {
  const { t } = useT();
  const { methods, minutes, error } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== "idle";
  if (result?.state === "sent")
    return (
      <div className="hub-page hub-narrow">
        <h1>{t("hub.sent")}</h1>
        <p>{t("hub.sentNote", { minutes })}</p>
      </div>
    );
  const problem = result
    ? t(`hub.signIn.${result.state}`)
    : error
      ? t(ERRORS[error] ?? "hub.signIn.failed")
      : null;
  return (
    <div className="hub-page hub-split">
      <div className="hub-split-art">
        <Metro />
        <p>{t("hub.hero")}</p>
      </div>
      <div className="hub-split-form">
        <h1>{t("hub.signIn")}</h1>
        <p>{t("hub.signInNote")}</p>
        {problem && (
          <p role="alert" className="hub-note">
            {problem}
          </p>
        )}
        {(methods.google || methods.github) && (
          <Form method="post" className="hub-form">
            <label className="hub-check">
              <input type="checkbox" name="age" required /> {t("hub.age")}
            </label>
            {(["google", "github"] as const).map(
              (name) =>
                methods[name] && (
                  <button
                    key={name}
                    className="mr-button"
                    data-kind="secondary"
                    name="with"
                    value={name}
                    disabled={busy}
                  >
                    <Logo of={name} /> {t(`hub.${name}`)}
                  </button>
                ),
            )}
            <small>{t("hub.signInMail")}</small>
            <small>
              <Link to="/terms">{t("hub.terms")}</Link> ·{" "}
              <Link to="/privacy">{t("hub.privacy")}</Link>
            </small>
          </Form>
        )}
        {methods.email && (
          <Form method="post" className="hub-form">
            <label htmlFor="email">{t("hub.email")}</label>
            <input id="email" name="email" type="email" autoComplete="email" required />
            <label className="hub-check">
              <input type="checkbox" name="age" required /> {t("hub.age")}
            </label>
            <button className="mr-button" data-kind="secondary" disabled={busy}>
              {t("hub.sendLink")}
            </button>
          </Form>
        )}
      </div>
    </div>
  );
}
