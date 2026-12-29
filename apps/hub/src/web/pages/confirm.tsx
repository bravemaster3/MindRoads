import { redirect, useLoaderData, type LoaderFunctionArgs, type MetaFunction } from "react-router";
import { nextOf } from "../server.ts";
import { about, localeIn, useT } from "../words.ts";

/** Mail programs open links to check them. Only the button uses the link up. */
export const loader = ({ request }: LoaderFunctionArgs) => {
  const token = new URL(request.url).searchParams.get("token");
  return token ? { token, next: nextOf(request) } : redirect("/sign-in");
};
// The address holds the key to the account, so it is told to nobody.
export const headers = () => ({ "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" });
export const meta: MetaFunction = ({ matches }) => about(localeIn(matches).t("hub.signIn"));

export default function Confirm() {
  const { t } = useT();
  const { token, next } = useLoaderData<{ token: string; next: string }>();
  return (
    <div className="hub-page hub-narrow">
      <h1>{t("hub.almost")}</h1>
      <form action="/api/auth/magic-link/verify" className="hub-form">
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="callbackURL" value={next} />
        <input type="hidden" name="errorCallbackURL" value="/sign-in" />
        <button className="mr-button" data-kind="primary">
          {t("hub.signInNow")}
        </button>
      </form>
    </div>
  );
}
