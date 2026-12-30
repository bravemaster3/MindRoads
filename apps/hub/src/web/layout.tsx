import type { CSSProperties, ReactNode } from "react";
import { useT } from "./words.ts";

/** The parts that every page is built from. How they look stands in hub.css. */

/** The sign of Mindroads: three roads that begin at one place. */
export const Mark = () => (
  <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true" className="hub-mark">
    <rect width="32" height="32" rx="9" />
    <path d="M7.5 24V13a4 4 0 0 1 4-4h9a4 4 0 0 1 4 4v11M16 9v15" />
    <circle cx="16" cy="9" r="3.4" />
  </svg>
);

/** A drawn map of lines and stations. Only for the eye. */
export const Metro = () => (
  <svg viewBox="0 0 520 400" aria-hidden="true" className="hub-metro">
    <g>
      <path data-line="1" d="M70 90H120L230 200H400L800 600" />
      <path data-line="2" d="M60 330V290L150 200H230L330 100H2000" />
      <path data-line="3" d="M60 330H230L330 230V30" />
    </g>
    <g>
      <circle cx="70" cy="90" r="11" />
      <circle cx="230" cy="200" r="17" data-big="" />
      <circle cx="330" cy="100" r="17" data-big="" />
      <circle cx="430" cy="100" r="11" />
      <circle cx="460" cy="260" r="11" />
      <circle cx="60" cy="330" r="17" data-big="" />
      <circle cx="160" cy="330" r="11" />
      <circle cx="330" cy="30" r="11" />
    </g>
    <circle cx="330" cy="200" r="22" data-here="" />
  </svg>
);

/** Light or dark. The press is heard in public/theme.js. */
export const ThemeButton = () => {
  const { t } = useT();
  return (
    <button type="button" className="hub-theme" aria-label={t("hub.theme")} title={t("hub.theme")}>
      <svg
        viewBox="0 0 24 24"
        width="22"
        height="22"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M20 14.5A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z" />
        <g>
          <circle cx="12" cy="12" r="4" />
          <line x1="12" y1="2" x2="12" y2="4" />
          <line x1="12" y1="20" x2="12" y2="22" />
          <line x1="2" y1="12" x2="4" y2="12" />
          <line x1="20" y1="12" x2="22" y2="12" />
          <line x1="4.900" y1="4.900" x2="6.300" y2="6.300" />
          <line x1="17.700" y1="17.700" x2="19.100" y2="19.100" />
          <line x1="4.900" y1="19.100" x2="6.300" y2="17.700" />
          <line x1="17.700" y1="6.300" x2="19.100" y2="4.900" />
        </g>
      </svg>
    </button>
  );
};

/** What stands where a list has nothing yet. */
export const Empty = ({ title, children }: { title?: string; children: ReactNode }) => (
  <div className="hub-empty">
    <svg viewBox="0 0 160 40" aria-hidden="true">
      <path d="M12 20H148" />
      <circle cx="20" cy="20" r="9" />
      <circle cx="80" cy="20" r="9" />
      <circle cx="140" cy="20" r="9" />
    </svg>
    {title && <h3>{title}</h3>}
    <div>{children}</div>
  </div>
);

/** A page of text, such as the rules: every part is a stop on one line. */
export const TextPage = ({
  title,
  start,
  parts,
  cover,
  children,
}: {
  title: string;
  start: string;
  parts: readonly { id: string; title: string; body: ReactNode }[];
  /** One of the six cover colours. */
  cover: number;
  children?: ReactNode;
}) => {
  const { t } = useT();
  return (
    <div className="hub-page" style={{ "--cover": `var(--mr-cover-${cover})` } as CSSProperties}>
      <header className="hub-head">
        <h1>{title}</h1>
        <p>{start}</p>
      </header>
      <div className="hub-text">
        <nav aria-label={t("hub.onPage")}>
          <h2>{t("hub.onPage")}</h2>
          <ol>
            {parts.map((p) => (
              <li key={p.id}>
                <a href={`#${p.id}`}>{p.title}</a>
              </li>
            ))}
          </ol>
        </nav>
        <div>
          <div className="hub-stops">
            {parts.map((p) => (
              <section key={p.id} id={p.id}>
                <h2>{p.title}</h2>
                <p>{p.body}</p>
              </section>
            ))}
          </div>
          {children}
        </div>
      </div>
    </div>
  );
};

/** Who runs the site. The law asks for it. */
export const Contact = ({
  name,
  email,
  children,
}: {
  name: string;
  email: string;
  children?: ReactNode;
}) => {
  const { t } = useT();
  return (
    <section className="hub-panel">
      <h2>{t("hub.contact")}</h2>
      <p>
        {name}, <a href={`mailto:${email}`}>{email}</a>
      </p>
      {children}
    </section>
  );
};

/** The signs of the two services, as they ask to be shown. */
export const Logo = ({ of }: { of: "google" | "github" }) =>
  of === "google" ? (
    <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
      <path
        fill="#ea4335"
        d="M24 9.5c3.5 0 6.700 1.200 9.200 3.600l6.900-6.900C35.900 2.400 30.500 0 24 0 14.600 0 6.500 5.400 2.600 13.200l8 6.200C12.400 13.700 17.700 9.500 24 9.500z"
      />
      <path
        fill="#4285f4"
        d="M47 24.600c0-1.600-.2-3.100-.4-4.600H24v9h12.900c-.6 3-2.300 5.500-4.800 7.200l7.700 6C44.400 38 47 31.900 47 24.600z"
      />
      <path
        fill="#fbbc05"
        d="M10.500 28.600a14.500 14.500 0 0 1 0-9.200l-8-6.200a24 24 0 0 0 0 21.600z"
      />
      <path
        fill="#34a853"
        d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.700-6c-2.200 1.500-4.900 2.300-8.200 2.300-6.300 0-11.600-4.200-13.500-9.900l-8 6.200C6.500 42.600 14.600 48 24 48z"
      />
    </svg>
  ) : (
    <svg viewBox="0 0 16 16" width="20" height="20" aria-hidden="true" fill="currentColor">
      <path d="M8 0a8 8 0 0 0-2.530 15.590c.4.070.55-.17.55-.38v-1.490c-2.230.48-2.700-.94-2.700-.94-.36-.93-.89-1.170-.89-1.170-.73-.5.050-.49.050-.49.8.060 1.230.83 1.230.83.72 1.220 1.870.87 2.330.66.070-.52.280-.87.500-1.070-1.770-.2-3.640-.89-3.640-3.950 0-.87.310-1.590.82-2.150-.080-.2-.36-1.010.080-2.120 0 0 .67-.21 2.200.82a7.600 7.600 0 0 1 4 0c1.530-1.040 2.200-.82 2.200-.82.44 1.100.16 1.920.080 2.120.51.560.82 1.270.82 2.150 0 3.070-1.870 3.750-3.650 3.950.29.250.54.73.54 1.480v2.200c0 .21.150.46.55.38A8 8 0 0 0 8 0z" />
    </svg>
  );
