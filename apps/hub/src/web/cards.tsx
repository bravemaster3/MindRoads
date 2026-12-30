import type { CSSProperties } from "react";
import { Link } from "react-router";
import type { Card } from "../server/sharing.ts";
import { levelKey, useT } from "./words.ts";

/** Every roadmap keeps one colour. It follows from the id, as in the app. */
export const coverOf = (id: string) => {
  const n = Array.from(id).reduce((x, c) => Math.imul(x ^ c.charCodeAt(0), 0x01000193), 0x811c9dc5);
  return { "--cover": `var(--mr-cover-${((n >>> 0) % 6) + 1})` } as CSSProperties;
};
export const useLanguageName = () => {
  const { locale } = useT();
  return (tag: string) => new Intl.DisplayNames(locale, { type: "language" }).of(tag) ?? tag;
};

export const Facts = ({ card }: { card: Card }) => {
  const { t } = useT();
  const nameOf = useLanguageName();
  return (
    <>
      {[
        nameOf(card.language),
        t(levelKey(card.level)),
        t("home.length", { total: card.steps, hours: card.hours }),
      ].join(" · ")}
    </>
  );
};

export const Cards = ({ cards }: { cards: readonly Card[] }) => {
  const { t } = useT();
  return (
    <ul className="hub-cards">
      {cards.map((card) => (
        <li key={card.id} style={coverOf(card.id)}>
          <h3>
            <Link to={`/road/${card.id}`} lang={card.language}>
              {card.title}
            </Link>
          </h3>
          <p lang={card.language}>{card.summary}</p>
          <p className="hub-facts">
            <Facts card={card} />
          </p>
          <p className="hub-facts">{t("hub.keptBy", { name: card.keeper ?? t("hub.nobody") })}</p>
        </li>
      ))}
    </ul>
  );
};
