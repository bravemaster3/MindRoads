import {
  BaseEdge,
  EdgeLabelRenderer,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  getBezierPath,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { Visual } from "@mindroads/format";
import type { ElkNode } from "elkjs/lib/elk-api.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { Painted } from "./transit-map.tsx";

type Spec = Extract<Visual, { type: "concept_map" }>;
type Box = Node<{ label: string; down: boolean }, "box">;
type Line = Edge<{ label: string; x: number; y: number }, "line">;
const WIDTH = 132;
const LINE = 19;
/** Below this the words are too small. The map then becomes larger than its frame and can be moved. */
const SMALLEST = 0.8;

const heightOf = (text: string, width: number) =>
  Math.ceil((text.length * 7.8) / (width - 20)) * LINE + 16;

const BoxView = ({ data }: NodeProps<Box>) => (
  <div className="mr-concept">
    <Handle type="target" position={data.down ? Position.Top : Position.Left} />
    {data.label}
    <Handle type="source" position={data.down ? Position.Bottom : Position.Right} />
  </div>
);
const LineView = (p: EdgeProps<Line>) => {
  const [path] = getBezierPath(p);
  return (
    <>
      <BaseEdge path={path} {...(p.markerEnd ? { markerEnd: p.markerEnd } : {})} />
      {p.data?.label && (
        <EdgeLabelRenderer>
          <span
            className="mr-concept-label"
            style={{ transform: `translate(${p.data.x}px, ${p.data.y}px)` }}
          >
            {p.data.label}
          </span>
        </EdgeLabelRenderer>
      )}
    </>
  );
};
const nodeTypes = { box: BoxView };
const edgeTypes = { line: LineView };

interface Placed {
  nodes: Box[];
  edges: Line[];
  width: number;
  height: number;
}
const place = async (spec: Spec, down: boolean): Promise<Placed> => {
  const { default: Elk } = await import("elkjs/lib/elk.bundled.js");
  const labelWidth = (text: string) => Math.min(120, text.length * 7 + 8);
  const result: ElkNode = await new Elk().layout({
    id: "map",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": down ? "DOWN" : "RIGHT",
      "elk.layered.spacing.nodeNodeBetweenLayers": "40",
      "elk.spacing.nodeNode": "20",
      "elk.edgeLabels.placement": "CENTER",
    },
    children: spec.nodes.map((n) => ({
      id: n.key,
      width: WIDTH,
      height: heightOf(n.label, WIDTH),
    })),
    edges: spec.edges.map((e, i) => ({
      id: `e${i}`,
      sources: [e.from],
      targets: [e.to],
      labels: e.label
        ? [{ text: e.label, width: labelWidth(e.label), height: heightOf(e.label, 128) - 12 }]
        : [],
    })),
  });
  const label = new Map(spec.nodes.map((n) => [n.key, n.label]));
  return {
    width: result.width ?? 0,
    height: result.height ?? 0,
    nodes: (result.children ?? []).map((c) => ({
      id: c.id,
      type: "box",
      position: { x: c.x ?? 0, y: c.y ?? 0 },
      width: c.width ?? WIDTH,
      height: c.height ?? 40,
      data: { label: label.get(c.id)!, down },
    })),
    edges: (result.edges ?? []).map((e, i) => ({
      id: e.id,
      type: "line",
      source: spec.edges[i]!.from,
      target: spec.edges[i]!.to,
      focusable: false,
      markerEnd: { type: MarkerType.ArrowClosed, color: "var(--mr-ink-soft)" },
      data: {
        label: spec.edges[i]!.label ?? "",
        x: e.labels?.[0]?.x ?? 0,
        y: e.labels?.[0]?.y ?? 0,
      },
    })),
  };
};

export const ConceptMapView = ({
  visual,
  altText,
  onDone,
}: {
  visual: Spec;
  altText: string;
  onDone: (error: string | null) => void;
}) => {
  const frame = useRef<HTMLDivElement>(null);
  const [placed, setPlaced] = useState<(Placed & { frame: number }) | null>(null);
  const painted = useCallback(() => onDone(null), [onDone]);
  useEffect(() => {
    let live = true;
    const width = frame.current?.clientWidth ?? 600;
    // From side to side when that fits, otherwise from top to bottom.
    void (async () => {
      const across = await place(visual, false);
      const fitsAcross = across.width * SMALLEST <= width - 24;
      const best = fitsAcross ? across : await place(visual, true);
      if (live) setPlaced({ ...best, frame: width });
    })().catch((error: unknown) => live && onDone(String(error)));
    return () => {
      live = false;
    };
  }, [visual, onDone]);
  const scale = placed ? Math.min(1, Math.max(SMALLEST, (placed.frame - 24) / placed.width)) : 1;
  const height = placed ? Math.min(520, placed.height * scale + 24) : 200;
  const fits =
    placed !== null &&
    placed.width * scale <= placed.frame - 20 &&
    placed.height * scale <= height - 20;
  return (
    <div ref={frame} className="mr-concept-map" style={{ height, direction: "ltr" }}>
      {placed && (
        <ReactFlow
          nodes={placed.nodes}
          edges={placed.edges}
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
          <Painted tracks={placed.edges.length} onPainted={painted} />
        </ReactFlow>
      )}
    </div>
  );
};
