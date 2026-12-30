import { parseDrawing, type DrawingNode, type Visual } from "@mindroads/format";
import { lineColour } from "@mindroads/ui";
import { createElement, useMemo, useState, type ReactNode } from "react";
import { InlineText, RichText } from "./inline.tsx";
import type { Say } from "./labels.ts";

type Of<T extends Visual["type"]> = Extract<Visual, { type: T }>;

/** Nested lists with branch lines: they wrap on a phone, and a screen reader hears the tree. */
export const MindMapView = ({ visual, altText }: { visual: Of<"mindmap">; altText: string }) => {
  const children = useMemo(() => Map.groupBy(visual.nodes, (n) => n.parent), [visual]);
  const [open, setOpen] = useState<readonly string[]>([]);
  /** A node that has more to say is a button, and the text opens right below it. */
  const nodeView = (n: Of<"mindmap">["nodes"][number], own?: string) => {
    const style = own ? { borderColor: own } : undefined;
    if (!n.detail) return own ? <span style={style}>{n.label}</span> : <strong>{n.label}</strong>;
    const shown = open.includes(n.key);
    return (
      <>
        <button
          type="button"
          style={style}
          aria-expanded={shown}
          onClick={() =>
            setOpen((now) => (shown ? now.filter((k) => k !== n.key) : [...now, n.key]))
          }
        >
          {n.label}
        </button>
        {shown && (
          <div className="mr-mindmap-detail">
            <RichText text={n.detail} />
          </div>
        )}
      </>
    );
  };
  const branch = (parent: string, colour: string | null): ReactNode => {
    const nodes = children.get(parent);
    return (
      nodes && (
        <ul>
          {nodes.map((n, i) => {
            const own = colour ?? lineColour(i);
            return (
              <li key={n.key} style={{ borderColor: own }}>
                {nodeView(n, own)}
                {branch(n.key, own)}
              </li>
            );
          })}
        </ul>
      )
    );
  };
  const [centre] = visual.nodes;
  return (
    <div className="mr-mindmap" role="group" aria-label={altText}>
      {nodeView(centre!)}
      {branch(centre!.key, null)}
    </div>
  );
};

export const TimelineView = ({ visual, altText }: { visual: Of<"timeline">; altText: string }) => (
  <ol className="mr-timeline" aria-label={altText}>
    {visual.events.map((e, i) => (
      <li key={i}>
        <small>{e.when}</small>
        <strong>{e.title}</strong>
        {e.detail && (
          <span>
            <InlineText text={e.detail} />
          </span>
        )}
      </li>
    ))}
  </ol>
);

/** React's names for the attributes that parseDrawing lets through. */
const property = (name: string) =>
  name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
const draw = (node: DrawingNode | string, key: number): ReactNode =>
  typeof node === "string"
    ? node
    : createElement(
        node.name,
        {
          key,
          ...Object.fromEntries(Object.entries(node.attributes).map(([k, v]) => [property(k), v])),
        },
        ...node.children.map(draw),
      );

export const IllustrationView = ({
  visual,
  altText,
}: {
  visual: Of<"illustration">;
  altText: string;
}) => {
  const root = useMemo(() => parseDrawing(visual.svg), [visual]);
  return (
    <svg
      viewBox={root.attributes["viewBox"]}
      role="img"
      aria-label={altText}
      style={{ display: "block", width: "100%", maxWidth: 560, color: "var(--mr-ink)" }}
      fill="currentColor"
      fontSize="14"
    >
      {root.children.map(draw)}
    </svg>
  );
};

export const ImageView = ({
  visual: { from, author, licence },
  altText,
  say,
}: {
  visual: Of<"image">;
  altText: string;
  say: Say;
}) => (
  <div>
    {from.kind === "embedded" ? (
      <img
        src={`data:image/${from.format};base64,${from.data}`}
        alt={altText}
        style={{ display: "block", maxWidth: "100%", height: "auto" }}
      />
    ) : (
      <p>
        {altText}{" "}
        <a href={from.page} target="_blank" rel="noreferrer">
          {say("visual.openPhoto")}
        </a>
      </p>
    )}
    <small>{say("visual.credit", { author, licence })}</small>
  </div>
);
