import type { Choice, Clash } from "@mindroads/format";
import {
  Form,
  Link,
  data,
  redirect,
  useActionData,
  useLoaderData,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from "react-router";
import { hub } from "../../server/context.ts";
import { accept, clashKey, close, readSuggestion } from "../../server/improve.ts";
import { ShareError } from "../../server/sharing.ts";
import { Changes, diffOf } from "../changes.tsx";
import { useDark } from "../dark.ts";
import { personOf, signedIn, textOf } from "../server.ts";
import { about, localeIn, useT } from "../words.ts";

export const loader = async (asked: LoaderFunctionArgs) => {
  const { id, suggestion } = asked.params;
  const [found, person] = await Promise.all([
    readSuggestion(asked.context.get(hub), id!, suggestion!),
    personOf(asked),
  ]);
  if (!found) throw data(null, { status: 404 }) as unknown as Error;
  const { line, keeperId, before, after } = found;
  return {
    id: id!,
    line,
    title: before.roadmap.title,
    language: before.roadmap.language,
    diff: diffOf(before, after),
    mayDecide: person?.profile.id === keeperId,
    isMine: person?.profile.id === line.authorId,
  };
};

/** The texts in something that both changed, for a person to compare. */
const shown = (value: unknown): string | null => {
  if (value === undefined) return null;
  const texts: string[] = [];
  JSON.stringify(value, (key, x: unknown) => {
    if (typeof x === "string" && !["id", "type", "kind"].includes(key)) texts.push(x);
    return x;
  });
  return texts.join("\n") || JSON.stringify(value);
};
const forPage = (c: Clash) => ({ key: clashKey(c), ours: shown(c.ours), theirs: shown(c.theirs) });

export const action = async (asked: ActionFunctionArgs) => {
  const { profile } = await signedIn(asked);
  const parts = asked.context.get(hub);
  const { id, suggestion } = asked.params as { id: string; suggestion: string };
  const form = await asked.request.formData();
  const act = textOf(form, "do");
  if (act === "accept") {
    const choices: Record<string, Choice> = {};
    for (const [name, value] of form)
      if (name.startsWith("choice ") && (value === "ours" || value === "theirs"))
        choices[name.slice("choice ".length)] = value;
    try {
      const done = await accept(parts, profile.id, id, suggestion, choices);
      if (!("open" in done)) return redirect(`/road/${id}`);
      const steps = (await readSuggestion(parts, id, suggestion))?.after.steps ?? {};
      return { clashes: done.open.map((c) => ({ ...forPage(c), step: steps[c.path[1]!]?.title })) };
    } catch (error) {
      if (error instanceof ShareError) return data({ clashes: [] }, { status: 400 });
      throw error;
    }
  }
  await close(
    parts,
    profile.id,
    id,
    suggestion,
    act === "decline"
      ? { state: "declined", answer: textOf(form, "answer") }
      : { state: "withdrawn" },
  );
  return redirect(`/road/${id}/suggestions/${suggestion}`);
};
export const meta: MetaFunction = ({ matches }) => about(localeIn(matches).t("hub.suggest"));

export default function Suggestion() {
  const { t } = useT();
  const dark = useDark();
  const { id, line, title, language, diff, mayDecide, isMine } = useLoaderData<typeof loader>();
  const clashes = useActionData<typeof action>()?.clashes ?? [];
  const open = line.state === "open";
  return (
    <div className="hub-page">
      <p>
        <Link to={`/road/${id}`} lang={language}>
          {title}
        </Link>
      </p>
      <h1>{line.message}</h1>
      <p className="hub-facts">
        {t("hub.by", { name: line.author ?? t("hub.nobody") })} · {t(`hub.state.${line.state}`)}
      </p>
      {line.number && <p>{t("hub.becameVersion", { number: line.number })}</p>}
      {line.answer && <p className="hub-note hub-said">{line.answer}</p>}
      <h2>{t("hub.changed")}</h2>
      <Changes diff={diff} lang={language} dark={dark} />
      {open && mayDecide && (
        <>
          <Form method="post" className="hub-form">
            {clashes.length > 0 && (
              <section className="hub-note" role="alert">
                <h2>{t("hub.clash")}</h2>
                <p>{t("hub.clashNote")}</p>
              </section>
            )}
            {clashes.map((c) => (
              <fieldset key={c.key} className="hub-clash">
                <legend lang={c.step && language}>{c.step ?? t("hub.change.road")}</legend>
                {(["ours", "theirs"] as const).map((side) => (
                  <label key={side}>
                    <input type="radio" name={`choice ${c.key}`} value={side} required />
                    <span>
                      <strong>{t(side === "ours" ? "hub.clashOurs" : "hub.clashTheirs")}</strong>
                      <span className="hub-said" lang={language}>
                        {c[side] ?? t("hub.clashGone")}
                      </span>
                    </span>
                  </label>
                ))}
              </fieldset>
            ))}
            <button className="mr-button" data-kind="primary" name="do" value="accept">
              {t("hub.accept")}
            </button>
          </Form>
          <details>
            <summary>{t("hub.decline")}</summary>
            <Form method="post" className="hub-form">
              <label htmlFor="answer">{t("hub.declineWhy")}</label>
              <textarea id="answer" name="answer" rows={3} maxLength={1000} required />
              <button className="mr-button" data-kind="secondary" name="do" value="decline">
                {t("hub.decline")}
              </button>
            </Form>
          </details>
        </>
      )}
      {open && isMine && (
        <Form method="post">
          <button className="mr-button" data-kind="secondary" name="do" value="takeBack">
            {t("hub.takeBack")}
          </button>
        </Form>
      )}
    </div>
  );
}
