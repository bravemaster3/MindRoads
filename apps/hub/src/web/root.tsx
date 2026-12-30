import { APP_NAME, SUPPORT_URL, directionOf } from "@mindroads/i18n";
import {
  Link,
  Links,
  NavLink,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  data,
  isRouteErrorResponse,
  useRouteError,
  useRouteLoaderData,
  type LoaderFunctionArgs,
} from "react-router";
import type { ReactNode } from "react";
import { hub } from "../server/context.ts";
import { unread } from "../server/notices.ts";
import { localeOf, personOf } from "./server.ts";
import { Mark, Metro, ThemeButton } from "./layout.tsx";
import { useT } from "./words.ts";
import "@mindroads/ui/tokens.css";
import "./hub.css";

export const loader = async (asked: LoaderFunctionArgs) => {
  const chosen = new URL(asked.request.url).searchParams.has("lang");
  const locale = localeOf(asked.request);
  const person = await personOf(asked);
  const { db } = asked.context.get(hub);
  // Mails speak the language in which somebody uses the hub.
  if (person && person.profile.locale !== locale)
    await db.query("update profiles set locale = $2 where id = $1", [person.profile.id, locale]);
  return data(
    {
      locale,
      signedIn: person !== null,
      moderates: person?.moderates ?? false,
      news: person ? await unread(db, person.profile.id) : 0,
    },
    chosen
      ? { headers: { "set-cookie": `lang=${locale}; Path=/; Max-Age=31536000; SameSite=Lax` } }
      : {},
  );
};

export const Layout = ({ children }: { children: ReactNode }) => {
  const known = useRouteLoaderData<typeof loader>("root");
  const { t, locale } = useT();
  return (
    <html lang={locale} dir={directionOf(locale)} suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="/icon.svg" type="image/svg+xml" />
        <Meta />
        <Links />
      </head>
      <body>
        {/* Before the first drawing, so that a dark screen never flashes white. */}
        <script src="/theme.js" />
        <a className="hub-skip" href="#main">
          {t("hub.skip")}
        </a>
        <header className="hub-bar">
          <div className="hub-top">
            <Link className="hub-brand" to="/">
              <Mark />
              {APP_NAME}
            </Link>
            <nav aria-label={t("hub.nav")}>
              {known?.signedIn && (
                <>
                  <NavLink to="/mine">{t("hub.mine")}</NavLink>
                  <NavLink to="/messages">
                    {t("hub.news")}
                    {known.news > 0 && (
                      <span
                        className="hub-count"
                        role="img"
                        aria-label={t("hub.newsCount", { count: known.news })}
                      >
                        {known.news}
                      </span>
                    )}
                  </NavLink>
                  {known.moderates && <NavLink to="/moderate">{t("hub.moderate")}</NavLink>}
                  <NavLink to="/account">{t("hub.account")}</NavLink>
                </>
              )}
              {known && !known.signedIn && <NavLink to="/sign-in">{t("hub.signIn")}</NavLink>}
              <NavLink className="hub-cta" to="/share">
                {t("hub.share")}
              </NavLink>
            </nav>
            <ThemeButton />
          </div>
        </header>
        <main id="main" tabIndex={-1}>
          {children}
        </main>
        <footer className="hub-foot">
          <div>
            <section>
              <p className="hub-brand">
                <Mark />
                {APP_NAME}
              </p>
              <p>{t("hub.foot")}</p>
            </section>
            <nav aria-label={t("hub.about")}>
              <h2>{t("hub.about")}</h2>
              <Link to="/rules">{t("hub.rules")}</Link>
              <Link to="/privacy">{t("hub.privacy")}</Link>
              <Link to="/terms">{t("hub.terms")}</Link>
              <a href={SUPPORT_URL} rel="noreferrer">
                {t("hub.support", { name: APP_NAME })}
              </a>
            </nav>
            <nav aria-label={t("hub.language")}>
              <h2>{t("hub.language")}</h2>
              <a href="?lang=en" hrefLang="en" lang="en">
                English
              </a>
              <a href="?lang=fr" hrefLang="fr" lang="fr">
                Français
              </a>
            </nav>
          </div>
        </footer>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
};
export default function App() {
  return <Outlet />;
}

export const ErrorBoundary = () => {
  const { t } = useT();
  const error = useRouteError();
  const missing = isRouteErrorResponse(error) && error.status === 404;
  return (
    <div className="hub-page hub-split">
      <div className="hub-split-art">
        <Metro />
      </div>
      <div className="hub-split-form">
        <h1>{t(missing ? "hub.missing" : "hub.broken")}</h1>
        <p>{t(missing ? "hub.missingNote" : "hub.brokenNote")}</p>
        <p>
          <Link className="hub-go" to="/">
            {t("hub.toAll")}
          </Link>
        </p>
      </div>
    </div>
  );
};
