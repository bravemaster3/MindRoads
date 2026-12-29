import {
  Form,
  data,
  useActionData,
  useLoaderData,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from "react-router";
import { z } from "zod";
import { hub } from "../../server/context.ts";
import { perHour } from "../../server/limits.ts";
import { REASONS, read, report } from "../../server/sharing.ts";
import { textOf } from "../server.ts";
import { about, localeIn, useT } from "../words.ts";

const titleOf = async ({ context, params }: Pick<LoaderFunctionArgs, "context" | "params">) => {
  const found = await read(context.get(hub), params["id"]!);
  if (!found) throw data(null, { status: 404 }) as unknown as Error;
  return found.card.title;
};
export const loader = async (asked: LoaderFunctionArgs) => ({
  title: await titleOf(asked),
  comment: new URL(asked.request.url).searchParams.get("comment") ?? "",
  reasons: REASONS,
});

const Given = z.object({
  reason: z.enum(REASONS),
  details: z.string().min(10).max(5000),
  email: z.email().max(200).or(z.literal("")),
});
const mayReport = perHour(5);

export const action = async (asked: ActionFunctionArgs) => {
  await titleOf(asked);
  const form = await asked.request.formData();
  const given = Given.safeParse({
    reason: textOf(form, "reason"),
    details: textOf(form, "details"),
    email: textOf(form, "email"),
  });
  if (!given.success) return data({ number: null, slow: false }, { status: 400 });
  if (!mayReport(asked.request.headers.get("x-client-address") ?? ""))
    return data({ number: null, slow: true }, { status: 429 });
  const { reason, details, email } = given.data;
  const number = await report(asked.context.get(hub).db, {
    roadmap: asked.params["id"]!,
    reason,
    details,
    email: email || undefined,
    comment: textOf(form, "comment") || undefined,
  });
  return { number, slow: false };
};
export const meta: MetaFunction = ({ matches }) => about(localeIn(matches).t("hub.report"));

export default function Report() {
  const { t } = useT();
  const { title, reasons, comment } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  if (result?.number)
    return (
      <div className="hub-page hub-narrow">
        <h1>{t("hub.reported")}</h1>
        <p>{t("hub.reportedNote", { number: result.number })}</p>
      </div>
    );
  return (
    <div className="hub-page hub-narrow">
      <h1>{t("hub.report")}</h1>
      <p>{title}</p>
      {result && (
        <p role="alert" className="hub-note">
          {t(result.slow ? "hub.signIn.slow" : "hub.reportWrong")}
        </p>
      )}
      <Form method="post" className="hub-form">
        <input type="hidden" name="comment" value={comment} />
        <label htmlFor="reason">{t("hub.reason")}</label>
        <select id="reason" name="reason">
          {reasons.map((r) => (
            <option key={r} value={r}>
              {t(`hub.reason.${r}`)}
            </option>
          ))}
        </select>
        <label htmlFor="details">{t("hub.details")}</label>
        <textarea id="details" name="details" rows={6} minLength={10} maxLength={5000} required />
        <label htmlFor="email">{t("hub.reportEmail")}</label>
        <input id="email" name="email" type="email" autoComplete="email" />
        <button className="mr-button" data-kind="primary">
          {t("hub.send")}
        </button>
      </Form>
    </div>
  );
}
