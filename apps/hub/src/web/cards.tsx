import { Stations, coverColour } from "@mindroads/ui";
import type { CSSProperties } from "react";
import { Link } from "react-router";
import type { Card } from "../server/sharing.ts";
import { levelKey, useT } from "./words.ts";

/** Every roadmap keeps one colour, the same as in the app. */
export const coverOf = (id: string) => ({ "--cover": coverColour(id) }) as CSSProperties;
export const useLanguageName = () => {
  const { locale } = useT();
  return (tag: string) => new Intl.DisplayNames(locale, { type: "language" }).of(tag) ?? tag;
};

export const Facts = ({ card }: { card: Card }) => {
  const { t } = useT();
  const nameOf = useLanguageName();
  return (
    <ul className="hub-chips">
      <li>{nameOf(card.language)}</li>
      <li>{t(levelKey(card.level))}</li>
      <li>{t("home.length", { total: card.steps, hours: card.hours })}</li>
    </ul>
  );
};

export const Cards = ({ cards }: { cards: readonly Card[] }) => {
  const { t } = useT();
  return (
    <ul className="hub-cards">
      {cards.map((card) => (
        <li key={card.id} style={coverOf(card.id)}>
          <div className="hub-cover">
            <Stations id={card.id} count={card.steps} done={0} />
          </div>
          <h3>
            <Link to={`/road/${card.id}`} lang={card.language}>
              {card.title}
            </Link>
          </h3>
          <p lang={card.language}>{card.summary}</p>
          <Facts card={card} />
          <p className="hub-facts">{t("hub.keptBy", { name: card.keeper ?? t("hub.nobody") })}</p>
        </li>
      ))}
    </ul>
  );
};
