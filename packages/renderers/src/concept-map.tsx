import {
  BaseEdge,
  EdgeLabelRenderer,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { Visual } from "@mindroads/format";
import type { ElkNode } from "elkjs/lib/elk-api.js";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { RichText } from "./inline.tsx";
import type { Say } from "./labels.ts";
import { Painted } from "./transit-map.tsx";

/** Both are boxes with arrows. A flow keeps its direction, a concept map takes the one that fits. */
type Spec = Extract<Visual, { type: "concept_map" | "flow" }>;
interface Point {
  x: number;
  y: number;
}
type Box = Node<
  { label: string; open: boolean; far: boolean; panel: string; onChoose: () => void },
  "box"
>;
type Line = Edge<{ label: string; at: Point; wide: number; points: Point[]; far: boolean }, "line">;
const WIDTH = 144;
const LINE = 19;
/** Below this the words are too small. The map then becomes larger than its frame and can be moved. */
const SMALLEST = 0.8;

/** Room beside the words: the line around the box and its padding, twice. */
const BESIDE = 24;
/** A word longer than this is broken. The widest telephone picture still holds the box. */
const WIDEST = 260;

export type Measure = (text: string) => number;
/** Measures as the browser will draw it. Before its fonts are there, a wide guess. */
const measureIn = (font: string): Measure => {
  const pen = document.createElement("canvas").getContext("2d");
  if (!pen) return (text) => text.length * 8.6;
  pen.font = font;
  return (text) => pen.measureText(text).width;
};
/** As wide as its longest word needs, and as tall as its lines. */
export const sizeOf = (
  text: string,
  measure: Measure,
  { least = WIDTH, most = WIDEST, beside = BESIDE, line = LINE, above = 24 } = {},
): { width: number; height: number } => {
  const words = text.split(/\s+/).filter(Boolean);
  const longest = Math.max(0, ...words.map(measure));
  const width = Math.min(most, Math.max(least, Math.ceil(longest) + beside + 2));
  const room = width - beside;
  let lines = 1;
  let used = 0;
  for (const word of words) {
    const own = measure(word);
    const next = used === 0 ? own : used + measure(" ") + own;
    if (next <= room) used = next;
    else {
      const rows = Math.ceil(own / room);
      lines += rows - (used === 0 ? 1 : 0);
      used = own - (rows - 1) * room;
    }
  }
  return { width, height: lines * line + above };
};

/** A line through the points, with round corners. */
export const roundedPath = (points: readonly Point[], radius = 10): string => {
  const [first, ...rest] = points;
  if (!first) return "";
  let path = `M${first.x} ${first.y}`;
  rest.forEach((corner, i) => {
    const before = points[i]!;
    const after = rest[i + 1];
    if (!after) {
      path += `L${corner.x} ${corner.y}`;
      return;
    }
    const near = (to: Point): Point => {
      const length = Math.hypot(to.x - corner.x, to.y - corner.y) || 1;
      const part = Math.min(radius, length / 2) / length;
      return { x: corner.x + (to.x - corner.x) * part, y: corner.y + (to.y - corner.y) * part };
    };
    const [a, b] = [near(before), near(after)];
    path += `L${a.x} ${a.y}Q${corner.x} ${corner.y} ${b.x} ${b.y}`;
  });
  return path;
};

const BoxView = ({ data }: NodeProps<Box>) => (
  <>
    <Handle type="target" position={Position.Top} />
    <button
      type="button"
      className="mr-concept nopan"
      data-far={data.far}
      aria-expanded={data.open}
      aria-controls={data.panel}
      onClick={data.onChoose}
    >
      {data.label}
    </button>
    <Handle type="source" position={Position.Bottom} />
  </>
);
const LineView = ({ data, markerEnd }: EdgeProps<Line>) =>
  data && (
    <>
      <BaseEdge
        path={roundedPath(data.points)}
        style={{ opacity: data.far ? 0.25 : 1 }}
        {...(markerEnd ? { markerEnd } : {})}
      />
      {data.label && (
        <EdgeLabelRenderer>
          <span
            className="mr-concept-label"
            style={{
              transform: `translate(${data.at.x}px, ${data.at.y}px)`,
              opacity: data.far ? 0.4 : 1,
              width: data.wide,
            }}
          >
            {data.label}
          </span>
        </EdgeLabelRenderer>
      )}
    </>
  );
const nodeTypes = { box: BoxView };
const edgeTypes = { line: LineView };

interface Placed {
  boxes: Map<string, { x: number; y: number; width: number; height: number }>;
  lines: { at: Point; wide: number; points: Point[] }[];
  width: number;
  height: number;
}
const place = async (spec: Spec, down: boolean): Promise<Placed> => {
  const { default: Elk } = await import("elkjs/lib/elk.bundled.js");
  const family = getComputedStyle(document.body).fontFamily;
  await document.fonts.load(`600 15px ${family}`).catch(() => undefined);
  const [bold, plain] = [measureIn(`600 15px ${family}`), measureIn(`500 13px ${family}`)];
  const labelSize = (text: string) => {
    const least = Math.min(120, Math.ceil(plain(text)) + 10);
    return sizeOf(text, plain, { least, most: 180, beside: 8, line: 17, above: 2 });
  };
  const result: ElkNode = await new Elk().layout({
    id: "map",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": down ? "DOWN" : "RIGHT",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.layered.spacing.nodeNodeBetweenLayers": "44",
      "elk.layered.spacing.edgeNodeBetweenLayers": "20",
      "elk.spacing.nodeNode": "24",
      "elk.edgeLabels.placement": "CENTER",
    },
    children: spec.nodes.map((n) => ({
      id: n.key,
      ...sizeOf(n.label, bold),
    })),
    edges: spec.edges.map((e, i) => ({
      id: `e${i}`,
      sources: [e.from],
      targets: [e.to],
      labels: e.label ? [{ text: e.label, ...labelSize(e.label) }] : [],
    })),
  });
  return {
    width: result.width ?? 0,
    height: result.height ?? 0,
    boxes: new Map(
      (result.children ?? []).map((c) => [
        c.id,
        { x: c.x ?? 0, y: c.y ?? 0, width: c.width ?? WIDTH, height: c.height ?? 44 },
      ]),
    ),
    lines: (result.edges ?? []).map((e) => {
      const section = e.sections?.[0];
      return {
        at: { x: e.labels?.[0]?.x ?? 0, y: e.labels?.[0]?.y ?? 0 },
        wide: e.labels?.[0]?.width ?? 0,
        points: section
          ? [section.startPoint, ...(section.bendPoints ?? []), section.endPoint]
          : [],
      };
    }),
  };
};

export const ConceptMapView = ({
  visual,
  altText,
  say,
  onDone,
}: {
  visual: Spec;
  altText: string;
  say: Say;
  onDone: (error: string | null) => void;
}) => {
  const frame = useRef<HTMLDivElement>(null);
  const panel = useId();
  const [placed, setPlaced] = useState<(Placed & { frame: number }) | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const painted = useCallback(() => onDone(null), [onDone]);
  useEffect(() => {
    let live = true;
    const width = frame.current?.clientWidth ?? 600;
    void (async () => {
      const wantsDown = visual.type === "flow" && visual.direction === "down";
      const across = wantsDown ? null : await place(visual, false);
      const best =
        across && across.width * SMALLEST <= width - 24 ? across : await place(visual, true);
      if (live) setPlaced({ ...best, frame: width });
    })().catch((error: unknown) => live && onDone(String(error)));
    return () => {
      live = false;
    };
  }, [visual, onDone]);

  const [nodes, edges] = useMemo((): [Box[], Line[]] => {
    if (!placed) return [[], []];
    const near = new Set(
      visual.edges.flatMap((e) => (e.from === chosen || e.to === chosen ? [e.from, e.to] : [])),
    );
    return [
      visual.nodes.map((n) => {
        const { x, y, width, height } = placed.boxes.get(n.key)!;
        return {
          id: n.key,
          type: "box",
          position: { x, y },
          width,
          height,
          data: {
            label: n.label,
            open: n.key === chosen,
            far: chosen !== null && n.key !== chosen && !near.has(n.key),
            panel,
            onChoose: () => setChosen((now) => (now === n.key ? null : n.key)),
          },
        };
      }),
      visual.edges.map((e, i) => ({
        id: `e${i}`,
        type: "line",
        source: e.from,
        target: e.to,
        focusable: false,
        markerEnd: { type: MarkerType.ArrowClosed, color: "var(--mr-ink-soft)" },
        data: {
          label: e.label ?? "",
          ...placed.lines[i]!,
          far: chosen !== null && e.from !== chosen && e.to !== chosen,
        },
      })),
    ];
  }, [visual, placed, chosen, panel]);

  const scale = placed ? Math.min(1, Math.max(SMALLEST, (placed.frame - 24) / placed.width)) : 1;
  const height = placed ? placed.height * scale + 24 : 200;
  // It is always shown at its full height. Only a very wide one has to be moved.
  const fits = placed !== null && placed.width * scale <= placed.frame - 20;
  return (
    <>
      <div ref={frame} className="mr-concept-map" style={{ height, direction: "ltr" }}>
        {placed && (
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            defaultViewport={{
              x: fits ? (placed.frame - placed.width * scale) / 2 : 12,
              y: 12,
              zoom: scale,
            }}
            minZoom={SMALLEST}
            maxZoom={1}
            nodesDraggable={false}
            nodesConnectable={false}
            nodesFocusable={false}
            elementsSelectable={false}
            // Never in the way of scrolling the page.
            panOnDrag={!fits}
            zoomOnScroll={false}
            zoomOnPinch={false}
            zoomOnDoubleClick={false}
            preventScrolling={false}
            aria-label={altText}
          >
            <Painted tracks={edges.length} onPainted={painted} />
          </ReactFlow>
        )}
      </div>
      <NodePanel id={panel} visual={visual} chosen={chosen} onChoose={setChosen} say={say} />
    </>
  );
};

/** What the chosen box is, and where its arrows lead. The same facts as the drawing, in words. */
const NodePanel = ({
  id,
  visual,
  chosen,
  onChoose,
  say,
}: {
  id: string;
  visual: Spec;
  chosen: string | null;
  onChoose: (key: string) => void;
  say: Say;
}) => {
  const node = visual.nodes.find((n) => n.key === chosen);
  const nameOf = (key: string) => visual.nodes.find((n) => n.key === key)!.label;
  const list = (title: string, lines: { key: string; label: string | undefined }[]) =>
    lines.length > 0 && (
      <div>
        <h3>{title}</h3>
        <ul>
          {lines.map(({ key, label }, i) => (
            <li key={i}>
              <button type="button" className="mr-link" onClick={() => onChoose(key)}>
                {nameOf(key)}
              </button>
              {label && <small> {label}</small>}
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <div id={id} aria-live="polite" className="mr-node-panel" hidden={!node}>
      {node && (
        <>
          <strong>{node.label}</strong>
          {node.detail && <RichText text={node.detail} />}
          <div className="mr-node-links">
            {list(
              say("visual.comesFrom"),
              visual.edges
                .filter((e) => e.to === node.key)
                .map((e) => ({ key: e.from, label: e.label })),
            )}
            {list(
              say("visual.leadsTo"),
              visual.edges
                .filter((e) => e.from === node.key)
                .map((e) => ({ key: e.to, label: e.label })),
            )}
          </div>
        </>
      )}
    </div>
  );
};
