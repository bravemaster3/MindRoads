import { readRoadmapFile, seal, type Content } from "@mindroads/format";
import {
  Form,
  Link,
  data,
  redirect,
  useActionData,
  useLoaderData,
  useNavigation,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from "react-router";
import { fieldsOf, stepsInOrder, withTexts } from "../../fields.ts";
import { hub } from "../../server/context.ts";
import { suggest } from "../../server/improve.ts";
import { ShareError, read } from "../../server/sharing.ts";
import { named, signedIn, textOf } from "../server.ts";
import { about, localeIn, useT } from "../words.ts";

const find = async (
  { context, params, request }: Pick<LoaderFunctionArgs, "context" | "params" | "request">,
  number?: number,
) => {
  const found = await read(context.get(hub), params["id"]!, number);
  const id = new URL(request.url).searchParams.get("step") ?? "";
  const step = found && Object.hasOwn(found.content.steps, id) ? found.content.steps[id]! : null;
  if (!found) throw data(null, { status: 404 }) as unknown as Error;
  return { found, step };
};
export const loader = async (asked: LoaderFunctionArgs) => {
  const { profile } = await signedIn(asked);
  const { found, step } = await find(asked);
  const { title, language } = found.content.roadmap;
  return {
    id: found.card.id,
    title,
    language,
    number: found.shown,
    name: profile.name,
    step: step && { id: step.id, title: step.title, fields: fieldsOf(step) },
    steps: stepsInOrder(found.content).map((s) => ({ id: s.id, title: s.title })),
  };
};
export const action = async (asked: ActionFunctionArgs) => {
  const person = await signedIn(asked);
  const parts = asked.context.get(hub);
  const form = await asked.request.formData();
  const began = Number(textOf(form, "number"));
  const { found, step } = await find(
    asked,
    Number.isInteger(began) && began > 0 ? began : undefined,
  );
  const fail = (problem: ShareError["problem"]) => data({ problem }, { status: 400 });
  try {
    const profile = await named(asked, person.profile, form);
    const file = form.get("file");
    let content: Content;
    if (step) {
      const changed = withTexts(step, (key) => {
        const value = form.get(`text ${key}`);
        return typeof value === "string" ? value : undefined;
      });
      const { steps: _s, sources: _q, ...draft } = found.content.roadmap;
      content = await seal(
        draft,
        { ...found.content.steps, [step.id]: changed },
        found.content.sources,
      );
    } else {
      if (!(file instanceof File)) return fail("invalid");
      ({ content } = await readRoadmapFile(new Uint8Array(await file.arrayBuffer())));
    }
    const id = await suggest(
      parts,
      profile,
      found.card.id,
      content,
      textOf(form, "message"),
      // A form began with a version that we know. A file did not say.
      step ? found.shown : undefined,
    );
    return redirect(`/road/${found.card.id}/suggestions/${id}`);
  } catch (error) {
    if (error instanceof ShareError) return fail(error.problem);
    // The format refuses it: an empty title, HTML, or a file that is none.
    if (error instanceof Error && ["ZodError", "RoadmapFileError"].includes(error.name))
      return fail("invalid");
    throw error;
  }
};
export const meta: MetaFunction = ({ matches }) => about(localeIn(matches).t("hub.suggest"));

export default function Suggest() {
  const { t } = useT();
  const { id, title, language, number, name, step, steps } = useLoaderData<typeof loader>();
  const problem = useActionData<typeof action>()?.problem;
  const busy = useNavigation().state !== "idle";
  const rest = (
    <>
      {!name && (
        <label>
          {t("hub.name")}
          <input name="name" minLength={2} maxLength={60} required />
        </label>
      )}
      <label htmlFor="message">{t("hub.suggestWhy")}</label>
      <input id="message" name="message" maxLength={500} required />
      <input type="hidden" name="number" value={number} />
      <button className="mr-button" data-kind="primary" disabled={busy}>
        {t("hub.suggestSend")}
      </button>
    </>
  );
  return (
    <div className="hub-page hub-narrow">
      <p>
        <Link to={step ? `/road/${id}/${step.id}` : `/road/${id}`} lang={language}>
          {step?.title ?? title}
        </Link>
      </p>
      <h1>{t("hub.suggest")}</h1>
      {problem && (
        <p role="alert" className="hub-note">
          {t(`hub.problem.${problem}`)}
        </p>
      )}
      {step ? (
        <>
          <p>{t("hub.suggestNote")}</p>
          <Form method="post" className="hub-form" key={step.id}>
            {step.fields.map((f) => (
              <div key={f.key}>
                <label htmlFor={`f-${f.key}`}>{t(`hub.part.${f.part}`)}</label>
                <textarea
                  id={`f-${f.key}`}
                  name={`text ${f.key}`}
                  defaultValue={f.text}
                  lang={language}
                  rows={Math.min(12, Math.max(1, Math.ceil(f.text.length / 70)))}
                />
              </div>
            ))}
            {rest}
          </Form>
        </>
      ) : (
        <>
          <ol className="hub-list" lang={language}>
            {steps.map((s) => (
              <li key={s.id}>
                <Link to={`?step=${s.id}`}>{s.title}</Link>
              </li>
            ))}
          </ol>
          <p>{t("hub.suggestFile")}</p>
          <Form method="post" encType="multipart/form-data" className="hub-form">
            <label htmlFor="file">{t("hub.file")}</label>
            <input id="file" name="file" type="file" accept=".mindroad" required />
            {rest}
          </Form>
        </>
      )}
    </div>
  );
}
