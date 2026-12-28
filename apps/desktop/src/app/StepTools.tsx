import {
  addResource,
  draftReady,
  dropWish,
  goBackTo,
  keepDraft,
  removeBlock,
  wishFor,
  type Project,
} from "@mindroads/engine";
import type { Step } from "@mindroads/format";
import { videoIdOf } from "@mindroads/renderers";
import { Button, Notice } from "@mindroads/ui";
import { useState } from "react";
import { pageFetcher } from "../host.ts";
import { useT } from "../i18n.tsx";
import { ChangeAll, IDEAS } from "./ChangeAll.tsx";
import { edit, editNow, run, useMaker } from "./maker.ts";
import { Working } from "./Working.tsx";

/** The old and the new version, one press apart. Nothing changes until the learner chooses. */
export const VersionBar = ({
  project,
  step,
  showNew,
  onShow,
}: {
  project: Project;
  step: Step;
  showNew: boolean;
  onShow: (showNew: boolean) => void;
}) => {
  const { t } = useT();
  if (!draftReady(project, step.id)) return null;
  const choose = (act: (p: Project) => Project) => {
    onShow(false);
    void edit(project.id, act);
  };
  return (
    <section className="mr-choose" aria-label={t("change.ready")}>
      <p>
        <strong>{t("change.ready")}</strong> {project.wishes[step.id]?.text}
      </p>
      <div role="group" aria-label={t("change.show")}>
        <button type="button" aria-pressed={!showNew} onClick={() => onShow(false)}>
          {t("change.now")}
        </button>
        <button type="button" aria-pressed={showNew} onClick={() => onShow(true)}>
          {t("change.new")}
        </button>
      </div>
      <div className="mr-sheet-actions">
        <Button kind="primary" onClick={() => choose((p) => keepDraft(p, step.id))}>
          {t("change.keepNew")}
        </Button>
        <Button onClick={() => choose((p) => dropWish(p, step.id))}>{t("change.keepOld")}</Button>
      </div>
    </section>
  );
};

const Change = ({ project, step }: { project: Project; step: Step }) => {
  const { t } = useT();
  const maker = useMaker();
  const [text, setText] = useState("");
  const wish = project.wishes[step.id];
  const ask = (words: string) => {
    setText("");
    void edit(project.id, (p) => wishFor(p, step.id, words)).then(() => run(project.id));
  };
  if (draftReady(project, step.id))
    return (
      <Notice tone="good">
        {t("change.ready")}{" "}
        <button type="button" className="mr-link" onClick={() => window.scrollTo(0, 0)}>
          {t("change.look")}
        </button>
      </Notice>
    );
  if (wish && !wish.failed) {
    const here =
      maker.running === project.id && maker.job && "step" in maker.job ? maker.job : null;
    return (
      <div role="status">
        <p>
          <strong>{t("change.working")}</strong> {wish.text || t("change.shorter")}
        </p>
        {here?.step === step.id ? (
          <Working job={here} />
        ) : maker.running ? (
          <p>{t("change.waits")}</p>
        ) : (
          <Button kind="primary" onClick={() => void run(project.id)}>
            {t("make.goOn")}
          </Button>
        )}
        <Button
          onClick={() => {
            const change = here?.step === step.id ? editNow : edit;
            void change(project.id, (p) => dropWish(p, step.id));
          }}
        >
          {t("change.cancel")}
        </Button>
      </div>
    );
  }
  return (
    <>
      {wish?.failed && <Notice tone="warning">{t("change.failed")}</Notice>}
      <p>{t("change.intro")}</p>
      <div className="mr-chips">
        {IDEAS.map((idea) => (
          <Button key={idea} onClick={() => ask(t(`change.${idea}`))}>
            {t(`change.${idea}`)}
          </Button>
        ))}
      </div>
      <form
        className="mr-line"
        onSubmit={(e) => {
          e.preventDefault();
          ask(text);
        }}
      >
        <label className="mr-field">
          {t("change.own")}
          <input
            type="text"
            required
            maxLength={500}
            value={text}
            placeholder={t("change.ownExample")}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <Button type="submit" kind="primary" disabled={!text.trim()}>
          {t("change.go")}
        </Button>
      </form>
    </>
  );
};

const Links = ({ project, step }: { project: Project; step: Step }) => {
  const { t } = useT();
  const [address, setAddress] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "unknown" | "missing">("idle");
  const add = async () => {
    const id = videoIdOf(address);
    if (!id) return setState("unknown");
    setState("busy");
    const url = `https://www.youtube.com/watch?v=${id}`;
    try {
      // YouTube says what the video is. That also proves that it exists.
      const page = await pageFetcher.fetchPage(
        `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`,
      );
      const about = JSON.parse(page.body) as { title?: unknown; author_name?: unknown };
      if (typeof about.title !== "string" || !about.title) throw new Error("no title");
      const title = about.title;
      const authors = typeof about.author_name === "string" ? [about.author_name] : [];
      await edit(project.id, (p) =>
        addResource(p, step.id, {
          url,
          title,
          authors,
          publisher: "YouTube",
          kind: "other",
          accessed: page.fetchedAt,
        }),
      );
      setAddress("");
      setState("idle");
    } catch {
      setState("missing");
    }
  };
  const words = `${step.title} ${project.scope?.title ?? project.request.topic}`;
  const resources = step.blocks.flatMap((b) =>
    b.type === "resource" ? [{ id: b.id, title: project.pages[b.sourceId]?.source.title }] : [],
  );
  return (
    <>
      <p>
        <a
          className="mr-link"
          href={`https://www.youtube.com/results?search_query=${encodeURIComponent(words)}`}
          target="_blank"
          rel="noreferrer"
        >
          {t("links.find")}
        </a>
      </p>
      <form
        className="mr-line"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <label className="mr-field">
          {t("links.paste")}
          <input
            type="text"
            required
            value={address}
            placeholder="https://www.youtube.com/watch?v="
            onChange={(e) => setAddress(e.target.value)}
          />
        </label>
        <Button type="submit" disabled={!address.trim() || state === "busy"}>
          {t("links.add")}
        </Button>
      </form>
      {(state === "unknown" || state === "missing") && (
        <Notice tone="error">{t(`links.${state}`)}</Notice>
      )}
      {resources.length > 0 && (
        <ul className="mr-list">
          {resources.map((r) => (
            <li key={r.id}>
              {r.title}{" "}
              <button
                type="button"
                className="mr-link"
                aria-label={t("links.removeOne", { title: r.title ?? "" })}
                onClick={() => void edit(project.id, (p) => removeBlock(p, step.id, r.id))}
              >
                {t("links.remove")}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
};

/** Everything a learner can do to a step that was made here. */
export const StepTools = ({ project, step }: { project: Project; step: Step }) => {
  const { t } = useT();
  const earlier = project.earlier[step.id] ?? [];
  const [all, setAll] = useState(false);
  return (
    <aside id="change" className="mr-tools" tabIndex={-1} aria-label={t("change.title")}>
      <section>
        <h2>{t(all ? "all.title" : "change.title")}</h2>
        <div className="mr-switch" role="group" aria-label={t("all.which")}>
          <button type="button" aria-pressed={!all} onClick={() => setAll(false)}>
            {t("all.one")}
          </button>
          <button type="button" aria-pressed={all} onClick={() => setAll(true)}>
            {t("all.every")}
          </button>
        </div>
        {all ? <ChangeAll project={project} /> : <Change project={project} step={step} />}
      </section>
      <section>
        <h2>{t("links.title")}</h2>
        <Links project={project} step={step} />
      </section>
      {earlier.length > 0 && (
        <details>
          <summary>{t("change.earlier", { count: earlier.length })}</summary>
          <ul className="mr-list">
            {earlier.map((old, i) => (
              <li key={i}>
                {t("change.version", { number: i + 1 })}{" "}
                <button
                  type="button"
                  className="mr-link"
                  onClick={() => void edit(project.id, (p) => goBackTo(p, step.id, i))}
                >
                  {t("change.back", { number: i + 1 })}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </aside>
  );
};
