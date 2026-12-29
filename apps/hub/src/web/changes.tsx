import { compare, compareWords, type Block, type Content, type Step } from "@mindroads/format";
import { VisualView } from "@mindroads/renderers";
import { fieldsOf } from "../fields.ts";
import { useT } from "./words.ts";

/** What a page needs to show the difference between two versions, made on the server. */
export type StepDiff = {
  id: string;
  title: string;
  kind: "added" | "removed" | "changed";
  moved: boolean;
  /** Texts that differ. `before` or `after` is missing when the text is new or gone. */
  texts: {
    key: string;
    part: ReturnType<typeof fieldsOf>[number]["part"];
    before?: string;
    after?: string;
  }[];
  drawings: { id: string; before?: Drawing; after?: Drawing }[];
  /** Something changed that has no text of its own. */
  other: boolean;
};
type Drawing = Pick<Extract<Block, { type: "visual" }>, "visual" | "altText">;
export interface Diff {
  title: { before: string; after: string } | null;
  summary: { before: string; after: string } | null;
  steps: StepDiff[];
  sources: number;
}

const drawingsOf = (step: Step | undefined) =>
  new Map(
    (step?.blocks ?? []).flatMap((b): [string, Drawing][] =>
      b.type === "visual" ? [[b.id, { visual: b.visual, altText: b.altText }]] : [],
    ),
  );
const pairs = <T,>(before: Map<string, T>, after: Map<string, T>) =>
  [...new Set([...after.keys(), ...before.keys()])]
    .map((key) => ({ key, before: before.get(key), after: after.get(key) }))
    .filter((x) => JSON.stringify(x.before) !== JSON.stringify(x.after));

export const diffOf = (before: Content, after: Content): Diff => {
  const { fields, steps, sources } = compare(before, after);
  const field = (name: "title" | "summary") => {
    const found = fields.find((f) => f.field === name);
    return found ? { before: String(found.before), after: String(found.after) } : null;
  };
  return {
    title: field("title"),
    summary: field("summary"),
    sources: sources.length,
    steps: steps.map((change) => {
      const [old, now] = [
        "before" in change ? change.before : undefined,
        "after" in change ? change.after : undefined,
      ];
      const texts = pairs(
        new Map((old ? fieldsOf(old) : []).map((f) => [f.key, f])),
        new Map((now ? fieldsOf(now) : []).map((f) => [f.key, f])),
      ).map((x) => ({
        key: x.key,
        part: (x.after ?? x.before)!.part,
        ...(x.before ? { before: x.before.text } : {}),
        ...(x.after ? { after: x.after.text } : {}),
      }));
      const drawings = pairs(drawingsOf(old), drawingsOf(now)).map((x) => ({
        id: x.key,
        ...(x.before ? { before: x.before } : {}),
        ...(x.after ? { after: x.after } : {}),
      }));
      const edited = change.kind === "changed" && change.edited;
      return {
        id: change.id,
        title: (now ?? old)!.title,
        kind: change.kind,
        moved: change.kind === "changed" && change.moved,
        texts,
        drawings,
        other: edited && texts.length + drawings.length === 0,
      };
    }),
  };
};

/** Old and new in one text. The marks are elements, so a screen reader can name them too. */
const Words = ({
  before = "",
  after = "",
  lang,
}: {
  before?: string | undefined;
  after?: string | undefined;
  lang: string;
}) => (
  <p className="hub-words" lang={lang}>
    {compareWords(before, after, lang).map((run, i) =>
      run.kind === "same" ? (
        <span key={i}>{run.text}</span>
      ) : run.kind === "added" ? (
        <ins key={i}>{run.text}</ins>
      ) : (
        <del key={i}>{run.text}</del>
      ),
    )}
  </p>
);

export const Changes = ({ diff, lang, dark }: { diff: Diff; lang: string; dark: boolean }) => {
  const { t, locale } = useT();
  const drawing = (d: Drawing, label: "before" | "after") => (
    <figure>
      <figcaption>{t(`hub.change.${label}`)}</figcaption>
      <VisualView visual={d.visual} altText={d.altText} dark={dark} locale={locale} say={t} />
    </figure>
  );
  const { title, summary, steps, sources } = diff;
  if (!title && !summary && steps.length + sources === 0) return <p>{t("hub.changedNothing")}</p>;
  return (
    <>
      {(title ?? summary) && (
        <section className="hub-change">
          <h3>{t("hub.change.road")}</h3>
          {title && <Words {...title} lang={lang} />}
          {summary && <Words {...summary} lang={lang} />}
        </section>
      )}
      {steps.map((step) => (
        <section key={step.id} className="hub-change">
          <h3>
            <span lang={lang}>{step.title}</span>{" "}
            {(step.kind !== "changed" || step.moved) && (
              <small>{t(`hub.change.${step.kind === "changed" ? "moved" : step.kind}`)}</small>
            )}
          </h3>
          {step.texts.map((x) => (
            <div key={x.key}>
              <h4>{t(`hub.part.${x.part}`)}</h4>
              <Words before={x.before} after={x.after} lang={lang} />
            </div>
          ))}
          {step.drawings.map((d) => (
            <div key={d.id} className="hub-drawings">
              {d.before && drawing(d.before, "before")}
              {d.after && drawing(d.after, "after")}
            </div>
          ))}
          {step.other && <p>{t("hub.change.other")}</p>}
        </section>
      ))}
      {sources > 0 && <p>{t("hub.change.sources", { count: sources })}</p>}
    </>
  );
};
