import { useLoaderData, type LoaderFunctionArgs, type MetaFunction } from "react-router";
import { about, localeIn, useT } from "../words.ts";

/** From the link in a mail. The button goes to server/app.ts, like the one in mail programs. */
export const loader = ({ request }: LoaderFunctionArgs) => {
  const asked = new URL(request.url).searchParams;
  return { key: asked.get("key") ?? "", done: asked.has("done") };
};
export const headers = () => ({ "Referrer-Policy": "no-referrer" });
export const meta: MetaFunction = ({ matches }) => about(localeIn(matches).t("hub.stop"));

export default function Stop() {
  const { t } = useT();
  const { key, done } = useLoaderData<typeof loader>();
  return (
    <div className="hub-page hub-narrow">
      <h1>{t("hub.stop")}</h1>
      {done ? (
        <p>{t("hub.stopDone")}</p>
      ) : (
        <>
          <p>{t("hub.stopNote")}</p>
          <form method="post" action={`/mail/stop?key=${encodeURIComponent(key)}`}>
            <button className="mr-button" data-kind="primary">
              {t("hub.stopNow")}
            </button>
          </form>
        </>
      )}
    </div>
  );
}
