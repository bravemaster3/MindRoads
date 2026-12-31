import { readRoadmapFile, type Content } from "@mindroads/format";
import { useState } from "react";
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
import { hub } from "../../server/context.ts";
import type { Database } from "../../server/db.ts";
import { dropDraft, readDraft } from "../../server/drafts.ts";
import { countOf, examsOf, shareExams } from "../../server/exams.ts";
import { readKept } from "../../server/kept.ts";
import { ShareError, share, type ShareProblem } from "../../server/sharing.ts";
import { named, signedIn, textOf } from "../server.ts";
import { about, localeIn, useT } from "../words.ts";

export const loader = async (asked: LoaderFunctionArgs) => {
  const { profile } = await signedIn(asked);
  const search = new URL(asked.request.url).searchParams;
  const { db } = asked.context.get(hub);
  const id = search.get("draft");
  const content = id && (await readDraft(db, id));
  const key = search.get("kept");
  const kept = key && (await readKept(db, key, profile.id));
  const roadmap = kept && kept.mine ? kept.content.roadmap.id : null;
  const mine = (shared: boolean) =>
    roadmap ? examsOf(db, { owner: profile.id, roadmap, shared }) : null;
  const [exams, out] = await Promise.all([mine(false), mine(true)]);
  return {
    name: profile.name,
    exams: countOf(exams),
    /** Everybody sees them already. */
    examsOut: out !== null,
    draft:
      id && content
        ? { field: "draft", id, content }
        : key && kept && kept.mine
          ? { field: "kept", id: key, content: kept.content }
          : null,
    /** The app sent something, and too much time went by. */
    late: Boolean(id) && !content,
  };
};
export const action = async (asked: ActionFunctionArgs) => {
  const person = await signedIn(asked);
  const { db, store } = asked.context.get(hub);
  const form = await asked.request.formData();
  const fail = (problem: ShareProblem | "agree" | "message") => data({ problem }, { status: 400 });
  const file = form.get("file");
  if (!form.has("agree")) return fail("agree");
  const message = textOf(form, "message");
  if (!message || message.length > 500) return fail("message");
  const draft = textOf(form, "draft");
  const key = textOf(form, "kept");
  const kept = key ? await readKept(db, key, person.profile.id) : null;
  const content = draft
    ? await readDraft(db, draft)
    : key
      ? kept?.mine
        ? kept.content
        : null
      : file instanceof File
        ? await readRoadmapFile(new Uint8Array(await file.arrayBuffer())).then(
            (x) => x.content,
            () => null,
          )
        : null;
  if (!content) return fail("invalid");
  try {
    const profile = await named(asked, person.profile, form);
    const { id } = content.roadmap;
    // Only a private copy has exams. A file or a draft leaves the shared ones as they are.
    const given = kept?.mine ? { wanted: form.has("exams") } : null;
    const changes = given && (given.wanted || (await hasShared(db, profile.id, id)));
    try {
      await share({ db, store }, profile, content, message);
    } catch (error) {
      // The lessons are the same as before. The exams may still be new.
      if (!(error instanceof ShareError && error.problem === "nothing_new" && changes)) throw error;
    }
    if (changes) await shareExams(db, profile.id, id, given.wanted);
    if (draft) await dropDraft(db, draft);
    return redirect(`/road/${id}`);
  } catch (error) {
    if (error instanceof ShareError) return fail(error.problem);
    throw error;
  }
};
const hasShared = async (db: Database, owner: string, roadmap: string) =>
  (await examsOf(db, { owner, roadmap, shared: true })) !== null;
export const meta: MetaFunction = ({ matches }) => about(localeIn(matches).t("hub.share"));

export default function Share() {
  const { t } = useT();
  const { name, draft, late, exams, examsOut } = useLoaderData<typeof loader>();
  const problem = useActionData<typeof action>()?.problem;
  const busy = useNavigation().state !== "idle";
  const [seen, setSeen] = useState<Content | "bad" | null>(null);
  const content = draft?.content ?? (seen === "bad" ? null : seen);
  return (
    <div className="hub-page hub-narrow">
      <h1>{t("hub.share")}</h1>
      {!draft && <p>{t("hub.shareNote")}</p>}
      {late && (
        <p role="alert" className="hub-note">
          {t("hub.draftGone")}
        </p>
      )}
      {problem && (
        <p role="alert" className="hub-note">
          {t(`hub.problem.${problem}`)}
        </p>
      )}
      <Form method="post" encType="multipart/form-data" className="hub-form">
        {draft ? (
          <input type="hidden" name={draft.field} value={draft.id} />
        ) : (
          <>
            <label htmlFor="file">{t("hub.file")}</label>
            <input
              id="file"
              name="file"
              type="file"
              accept=".mindroad"
              required
              onChange={(e) => {
                const file = e.target.files?.[0];
                setSeen(null);
                if (!file) return;
                void file
                  .arrayBuffer()
                  .then((bytes) => readRoadmapFile(new Uint8Array(bytes)))
                  .then(
                    (x) => setSeen(x.content),
                    () => setSeen("bad"),
                  );
              }}
            />
          </>
        )}
        {seen === "bad" && (
          <p role="alert" className="hub-note">
            {t("hub.problem.invalid")}
          </p>
        )}
        {content && <Preview content={content} />}
        {!name && (
          <>
            <label htmlFor="name">{t("hub.name")}</label>
            <input id="name" name="name" minLength={2} maxLength={60} required />
            <small>{t("hub.nameNote")}</small>
          </>
        )}
        <label htmlFor="message">{t("hub.message")}</label>
        <input
          id="message"
          name="message"
          maxLength={500}
          required
          defaultValue={t("hub.firstVersion")}
        />
        {exams > 0 && (
          <div>
            <label className="hub-check">
              <input
                type="checkbox"
                name="exams"
                defaultChecked={examsOut}
                aria-describedby="exams-note"
              />{" "}
              <span>{t("hub.exams.share", { count: exams })}</span>
            </label>
            <small id="exams-note">{t("hub.exams.shareNote")}</small>
          </div>
        )}
        <label className="hub-check">
          <input type="checkbox" name="agree" required /> <span>{t("hub.agree")}</span>
        </label>
        <button className="mr-button" data-kind="primary" disabled={busy || seen === "bad"}>
          {t("hub.shareNow")}
        </button>
        <small>
          <Link to="/rules">{t("hub.rules")}</Link>
        </small>
      </Form>
    </div>
  );
}

/** Exactly what becomes public, before it does. */
const Preview = ({ content }: { content: Content }) => {
  const { t } = useT();
  const { roadmap, steps, sources } = content;
  const used = Object.values(sources);
  return (
    <section className="hub-preview" aria-labelledby="preview">
      <h2 id="preview">{t("hub.public")}</h2>
      <h3 lang={roadmap.language}>{roadmap.title}</h3>
      <p lang={roadmap.language}>{roadmap.summary}</p>
      <p>{t("hub.publicCount", { steps: Object.keys(steps).length, sources: used.length })}</p>
      <details>
        <summary>{t("hub.publicSteps")}</summary>
        <ol lang={roadmap.language}>
          {roadmap.stages
            .flatMap((s) => s.stepIds)
            .map((id) => (
              <li key={id}>{steps[id]!.title}</li>
            ))}
        </ol>
      </details>
      {used.length > 0 && (
        <details>
          <summary>{t("hub.publicSources")}</summary>
          <ul>
            {used.map((s) => (
              <li key={s.id}>{s.title}</li>
            ))}
          </ul>
        </details>
      )}
      {roadmap.madeWith.model && <p>{t("hub.publicModel", { model: roadmap.madeWith.model })}</p>}
      <p>{t("hub.notPublic")}</p>
    </section>
  );
};
