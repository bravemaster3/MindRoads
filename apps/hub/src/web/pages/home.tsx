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
  return about(t("app.tagline"), t("hub.intro"));
};

export default function Home() {
  const { t } = useT();
  const { query, page, cards, more } = useLoaderData<typeof loader>();
  const to = (n: number) =>
    `/?${new URLSearchParams({ ...(query ? { q: query } : {}), ...(n ? { page: String(n) } : {}) })}`;
  return (
    <div className="hub-page">
      <h1>{t("app.tagline")}</h1>
      <p className="hub-intro">{t("hub.intro")}</p>
      <Form role="search" className="hub-search" key={query}>
        <label htmlFor="q">{t("hub.search")}</label>
        <div>
          <input id="q" name="q" type="search" defaultValue={query} maxLength={200} />
          <button className="mr-button" data-kind="primary">
            {t("hub.find")}
          </button>
        </div>
      </Form>
      <h2>{query ? t("hub.found", { query }) : t("hub.newest")}</h2>
      {cards.length > 0 ? (
        <Cards cards={cards} />
      ) : (
        <p>{t(query ? "hub.noneFound" : "hub.none")}</p>
      )}
      <p className="hub-row">
        {page > 0 && <Link to={to(page - 1)}>{t("hub.newer")}</Link>}
        {more && <Link to={to(page + 1)}>{t("hub.more")}</Link>}
      </p>
    </div>
  );
}
