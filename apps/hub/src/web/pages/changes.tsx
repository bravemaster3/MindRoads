import {
  Link,
  data,
  useLoaderData,
  type LoaderFunctionArgs,
  type MetaFunction,
} from "react-router";
import { hub } from "../../server/context.ts";
import { read } from "../../server/sharing.ts";
import { Changes, diffOf } from "../changes.tsx";
import { useDark } from "../dark.ts";
import { about, localeIn, useT } from "../words.ts";

export const loader = async ({ request, params, context }: LoaderFunctionArgs) => {
  const asked = new URL(request.url).searchParams;
  const number = (name: string) =>
    /^\d{1,6}$/.test(asked.get(name) ?? "") ? Number(asked.get(name)) : -1;
  const [from, to] = [number("from"), number("to")];
  const [before, after] = await Promise.all(
    [from, to].map((n) => read(context.get(hub), params["id"]!, n)),
  );
  if (!before || !after) throw data(null, { status: 404 }) as unknown as Error;
  const { title, language } = after.content.roadmap;
  return {
    id: after.card.id,
    title,
    language,
    from,
    to,
    diff: diffOf(before.content, after.content),
  };
};
export const meta: MetaFunction = ({ matches }) => about(localeIn(matches).t("hub.changed"));

export default function ChangesPage() {
  const { t } = useT();
  const dark = useDark();
  const { id, title, language, from, to, diff } = useLoaderData<typeof loader>();
  return (
    <div className="hub-page">
      <h1 lang={language}>
        <Link to={`/road/${id}`}>{title}</Link>
      </h1>
      <h2>{t("hub.changed")}</h2>
      <p>{t("hub.changedBetween", { from, to })}</p>
      <Changes diff={diff} lang={language} dark={dark} />
    </div>
  );
}
