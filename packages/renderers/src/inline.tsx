import type { Claim } from "@mindroads/format";
import { Fragment, createContext, use, useEffect, useState, type ReactNode } from "react";
import type { Say } from "./labels.ts";

/**
 * Restricted Markdown: paragraphs, lists, emphasis, code, links, maths and claim marks. The text
 * becomes a tree and the tree becomes React elements, so nothing in it can turn into HTML.
 */
export type Span =
  | { kind: "text"; text: string }
  | { kind: "code"; text: string }
  | { kind: "maths"; tex: string; wide: boolean }
  | { kind: "strong"; children: Span[] }
  | { kind: "em"; children: Span[] }
  | { kind: "link"; href: string; children: Span[] }
  | { kind: "claim"; id: string };
export type Paragraph =
  { kind: "paragraph"; children: Span[] } | { kind: "list"; ordered: boolean; items: Span[][] };

const SPAN =
  /`([^`]+)`|\$\$([\s\S]+?)\$\$|\$([^$\n]+)\$|\[\[claim:([^\]]+)\]\]|\*\*([^*]+(?:\*[^*]+\*[^*]*)*)\*\*|\*([^*\s](?:[^*]*[^*\s])?)\*|\[([^\]]+)\]\(((?:https:\/\/|mailto:)[^)\s]+)\)/g;

export const parseSpans = (text: string): Span[] => {
  const spans: Span[] = [];
  let at = 0;
  for (const m of text.matchAll(SPAN)) {
    if (m.index > at) spans.push({ kind: "text", text: text.slice(at, m.index) });
    at = m.index + m[0].length;
    if (m[1] !== undefined) spans.push({ kind: "code", text: m[1] });
    else if (m[2] !== undefined) spans.push({ kind: "maths", tex: m[2], wide: true });
    else if (m[3] !== undefined) spans.push({ kind: "maths", tex: m[3], wide: false });
    else if (m[4] !== undefined) spans.push({ kind: "claim", id: m[4] });
    else if (m[5] !== undefined) spans.push({ kind: "strong", children: parseSpans(m[5]) });
    else if (m[6] !== undefined) spans.push({ kind: "em", children: parseSpans(m[6]) });
    else spans.push({ kind: "link", href: m[8]!, children: parseSpans(m[7]!) });
  }
  if (at < text.length) spans.push({ kind: "text", text: text.slice(at) });
  return spans;
};

export const parseInline = (text: string): Paragraph[] => {
  const result: Paragraph[] = [];
  let open = false;
  for (const line of text.split("\n")) {
    const item = /^\s*(?:([-*])|\d{1,3}[.)])\s+(.*)$/.exec(line);
    const last = result.at(-1);
    if (item) {
      const ordered = item[1] === undefined;
      const spans = parseSpans(item[2]!);
      if (last?.kind === "list" && last.ordered === ordered) last.items.push(spans);
      else result.push({ kind: "list", ordered, items: [spans] });
      open = false;
    } else if (!line.trim()) open = false;
    else if (open && last?.kind === "paragraph")
      last.children.push({ kind: "text", text: " " }, ...parseSpans(line));
    else {
      result.push({ kind: "paragraph", children: parseSpans(line) });
      open = true;
    }
  }
  return result;
};

/** Which claims the text around may refer to, and what happens when a mark is chosen. */
export const Claims = createContext<{
  claims: readonly Claim[];
  say: Say;
  open: (id: string) => void;
} | null>(null);

const ClaimMark = ({ id }: { id: string }) => {
  const context = use(Claims);
  const index = context?.claims.findIndex((c) => c.id === id) ?? -1;
  if (!context || index < 0) return null;
  const { status } = context.claims[index]!;
  const words = context.say(`claim.${status}`);
  return (
    <button
      type="button"
      className="mr-claim"
      data-status={status}
      aria-label={context.say("claim.open", { number: index + 1, status: words })}
      onClick={() => context.open(id)}
    >
      {index + 1}
      {/* What has no source is marked where it is read, not only in the list below. */}
      {(status === "unsourced" || status === "disputed") && ` ${words}`}
    </button>
  );
};

const Maths = ({ tex, wide }: { tex: string; wide: boolean }) => {
  const [html, setHtml] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.all([import("katex"), import("katex/dist/katex.min.css")])
      .then(([{ default: katex }]) =>
        katex.renderToString(tex, {
          displayMode: wide,
          throwOnError: true,
          trust: false,
          maxSize: 20,
          maxExpand: 200,
        }),
      )
      .then(
        (result) => live && setHtml(result),
        // The source stays visible when KaTeX cannot read it.
        () => {},
      );
    return () => {
      live = false;
    };
  }, [tex, wide]);
  if (html === null) return <code>{tex}</code>;
  // KaTeX escapes its input and trust is off, so this is only its own markup.
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
};

const show = (spans: readonly Span[]): ReactNode =>
  spans.map((s, i) => {
    if (s.kind === "text") return <Fragment key={i}>{s.text}</Fragment>;
    if (s.kind === "code") return <code key={i}>{s.text}</code>;
    if (s.kind === "maths") return <Maths key={i} tex={s.tex} wide={s.wide} />;
    if (s.kind === "claim") return <ClaimMark key={i} id={s.id} />;
    if (s.kind === "strong") return <strong key={i}>{show(s.children)}</strong>;
    if (s.kind === "em") return <em key={i}>{show(s.children)}</em>;
    return (
      <a key={i} href={s.href} target="_blank" rel="noreferrer">
        {show(s.children)}
      </a>
    );
  });

/** Words inside a line, such as a table cell. Lists and paragraphs run together. */
export const InlineText = ({ text }: { text: string }) => <>{show(parseSpans(text))}</>;

export const RichText = ({ text }: { text: string }) => (
  <div className="mr-prose">
    {parseInline(text).map((p, i) => {
      if (p.kind === "paragraph") return <p key={i}>{show(p.children)}</p>;
      const items = p.items.map((spans, j) => <li key={j}>{show(spans)}</li>);
      return p.ordered ? <ol key={i}>{items}</ol> : <ul key={i}>{items}</ul>;
    })}
  </div>
);
