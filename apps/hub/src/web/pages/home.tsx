import {
  Form,
  Link,
  useLoaderData,
  type LoaderFunctionArgs,
  type MetaFunction,
} from "react-router";
import { hub } from "../../server/context.ts";
import { search } from "../../server/sharing.ts";
import { Cards } from "../cards.tsx";
import { Empty, Metro } from "../layout.tsx";
import { about, localeIn, useT } from "../words.ts";

export const loader = async ({ request, context }: LoaderFunctionArgs) => {
  const asked = new URL(request.url).searchParams;
  const query = asked.get("q")?.trim().slice(0, 200) ?? "";
  const page = Math.min(1000, Math.max(0, Math.trunc(Number(asked.get("page"))) || 0));
  const { db, meaning } = context.get(hub);
  return { query, page, ...(await search(db, { query, page }, meaning)) };
};
export const meta: MetaFunction = ({ matches }) => {
  const { t } = localeIn(matches);
  return about(t("app.tagline"), t("hub.heroNote"));
};

const HOW = ["find", "walk", "better"] as const;

export default function Home() {
  const { t } = useT();
  const { query, page, cards, more } = useLoaderData<typeof loader>();
  const to = (n: number) =>
    `/?${new URLSearchParams({ ...(query ? { q: query } : {}), ...(n ? { page: String(n) } : {}) })}`;
  const looking = Boolean(query) || page > 0;
  return (
    <div className="hub-page">
      <section className="hub-hero" data-small={looking}>
        <div>
          <h1>{t("hub.hero")}</h1>
          {!looking && <p>{t("hub.heroNote")}</p>}
          <Form role="search" className="hub-search" key={query}>
            <label htmlFor="q">{t("hub.search")}</label>
            <div>
              <input id="q" name="q" type="search" defaultValue={query} maxLength={200} />
              <button className="hub-go">{t("hub.find")}</button>
            </div>
          </Form>
        </div>
        <Metro />
      </section>
      <h2>{query ? t("hub.found", { query }) : t("hub.newest")}</h2>
      {cards.length > 0 ? (
        <Cards cards={cards} />
      ) : query ? (
        <Empty>{t("hub.noneFound")}</Empty>
      ) : (
        <Empty title={t("hub.first")}>
          <p>{t("hub.none")}</p>
          <Link className="hub-go" to="/share">
            {t("hub.firstGo")}
          </Link>
        </Empty>
      )}
      {(page > 0 || more) && (
        <p className="hub-row">
          {page > 0 && <Link to={to(page - 1)}>{t("hub.newer")}</Link>}
          {more && <Link to={to(page + 1)}>{t("hub.more")}</Link>}
        </p>
      )}
      {!looking && (
        <section className="hub-how">
          <h2>{t("hub.how")}</h2>
          <ol>
            {HOW.map((x) => (
              <li key={x}>
                <h3>{t(`hub.how.${x}`)}</h3>
                <p>{t(`hub.how.${x}Note`)}</p>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
