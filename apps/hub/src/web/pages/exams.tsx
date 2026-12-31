import { Info } from "@mindroads/ui";
import {
  Link,
  data,
  useLoaderData,
  type LoaderFunctionArgs,
  type MetaFunction,
} from "react-router";
import { examsOf } from "../../server/exams.ts";
import { examPlace } from "../exam-place.ts";
import { about, localeIn, useT } from "../words.ts";

export const loader = async (asked: LoaderFunctionArgs) => {
  const { db, place, base, road } = await examPlace(asked);
  const set = await examsOf(db, place);
  if (!set) throw data(null, { status: 404 }) as unknown as Error;
  return { base, road, papers: set.papers };
};
export const meta: MetaFunction<typeof loader> = ({ matches, loaderData }) => [
  ...about(localeIn(matches).t("hub.exams")),
  ...(loaderData?.base.startsWith("/kept/") ? [{ name: "robots", content: "noindex" }] : []),
];

/** The old exams of a roadmap. */
export default function ExamList() {
  const { t } = useT();
  const { base, road, papers } = useLoaderData<typeof loader>();
  return (
    <div className="hub-page">
      <p className="hub-back">
        <Link to={base}>{t("step.toMap")}</Link>
        <span lang={road.language}>{road.title}</span>
      </p>
      <div className="mr-headed">
        <h1>{t("hub.exams")}</h1>
        <Info label={t("info.open")}>{t("hub.exams.how")}</Info>
      </div>
      <section className="hub-panel">
        <ul className="hub-exams mr-exams" lang={road.language}>
          {papers.map((p) => (
            <li key={p.id}>
              <Link to={`${base}/exams/paper/${p.id}`}>{p.title}</Link>
              <small>{t("exam.of", { count: p.count })}</small>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
