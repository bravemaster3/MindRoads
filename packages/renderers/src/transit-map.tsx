import {
  BaseEdge,
  Controls,
  Handle,
  Position,
  ReactFlow,
  getSmoothStepPath,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { StationMark, lineColour, type StationState } from "@mindroads/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export interface Station {
  id: string;
  title: string;
  stage: number;
  state: StationState;
  stateLabel: string;
  /** Opens the step. Without it the station is only a mark. */
  href?: string;
}
export interface Track {
  from: string;
  to: string;
}

type StationNode = Node<{ station: Station }, "station">;
type TrackEdge = Edge<{ stage: number }, "track">;
const WIDTH = 136;
const HEIGHT = 72;
const MARK = 24;

/** Station on the line, name below it, so a line never crosses a name. */
const StationView = ({ data: { station } }: NodeProps<StationNode>) => (
  <div style={{ width: WIDTH, height: HEIGHT, textAlign: "center" }}>
    <Handle
      type="target"
      position={Position.Left}
      style={{ opacity: 0, top: MARK / 2, left: WIDTH / 2 }}
    />
    <Handle
      type="source"
      position={Position.Right}
      style={{ opacity: 0, top: MARK / 2, right: WIDTH / 2 }}
    />
    <div style={{ position: "relative", display: "flex", justifyContent: "center" }}>
      <StationMark state={station.state} stage={station.stage} />
    </div>
    <div style={{ fontSize: 14, lineHeight: 1.25, marginTop: 4 }}>
      {station.href ? (
        <a className="mr-station nopan" href={station.href}>
          {station.title}
          <span className="mr-hidden"> {station.stateLabel}</span>
        </a>
      ) : (
        station.title
      )}
    </div>
  </div>
);

const TrackView = (p: EdgeProps<TrackEdge>) => {
  const [path] = getSmoothStepPath({ ...p, borderRadius: 16 });
  return (
    <BaseEdge path={path} style={{ stroke: lineColour(p.data?.stage ?? 0), strokeWidth: 6 }} />
  );
};
const nodeTypes = { station: StationView };
const edgeTypes = { track: TrackView };

const layout = async (stations: Station[], tracks: Track[]) => {
  const { default: Elk } = await import("elkjs/lib/elk.bundled.js");
  const placed = await new Elk().layout({
    id: "map",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.layered.spacing.nodeNodeBetweenLayers": "32",
      "elk.spacing.nodeNode": "24",
      "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
      // Long roads continue on the next row, short ones stay on one.
      "elk.layered.wrapping.strategy": stations.length > 12 ? "MULTI_EDGE" : "OFF",
      "elk.aspectRatio": "1.6",
    },
    children: stations.map((s) => ({ id: s.id, width: WIDTH, height: HEIGHT })),
    edges: tracks.map((t, i) => ({ id: `t${i}`, sources: [t.from], targets: [t.to] })),
  });
  return new Map((placed.children ?? []).map((c) => [c.id, { x: c.x ?? 0, y: c.y ?? 0 }]));
};

/**
 * Reports once every track is drawn and the stations are visible. It looks at the page itself,
 * because useNodesInitialized stays false when nodes are passed in without a change handler.
 */
export const Painted = ({ tracks, onPainted }: { tracks: number; onPainted: () => void }) => {
  const marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let frame = 0;
    const look = () => {
      const map = marker.current?.closest(".react-flow");
      const station = map?.querySelector<HTMLElement>(".react-flow__node");
      const drawn = map?.querySelectorAll(".react-flow__edge-path").length ?? 0;
      if (station && getComputedStyle(station).visibility === "visible" && drawn >= tracks)
        onPainted();
      else frame = requestAnimationFrame(look);
    };
    frame = requestAnimationFrame(look);
    return () => cancelAnimationFrame(frame);
  }, [tracks, onPainted]);
  return <span ref={marker} hidden />;
};

/** React Flow reads the theme from data-theme on the page. The wide map. Narrow screens and screen readers use StationList. */
export const TransitMap = ({
  stations,
  tracks,
  label,
  onReady,
  still = false,
}: {
  stations: Station[];
  tracks: Track[];
  label: string;
  onReady?: (ms: number) => void;
  /** Fits the picture and leaves scrolling to the page. For small maps. */
  still?: boolean;
}) => {
  const [places, setPlaces] = useState<Map<string, { x: number; y: number }> | null>(null);
  const [started] = useState(() => performance.now());
  useEffect(() => {
    let live = true;
    void layout(stations, tracks).then((p) => live && setPlaces(p));
    return () => {
      live = false;
    };
  }, [stations, tracks]);

  const painted = useCallback(() => onReady?.(performance.now() - started), [onReady, started]);
  const nodes = useMemo((): StationNode[] => {
    if (!places) return [];
    return stations.map((station) => ({
      id: station.id,
      type: "station",
      position: places.get(station.id) ?? { x: 0, y: 0 },
      data: { station },
      ariaLabel: `${station.title}, ${station.stateLabel}`,
    }));
  }, [stations, places]);
  const edges = useMemo((): TrackEdge[] => {
    const stageOf = new Map(stations.map((s) => [s.id, s.stage]));
    return tracks.map((t, i) => ({
      id: `t${i}`,
      type: "track",
      source: t.from,
      target: t.to,
      focusable: false,
      data: { stage: stageOf.get(t.to) ?? 0 },
    }));
  }, [stations, tracks]);
  if (!places) return null;
  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      nodesDraggable={false}
      nodesConnectable={false}
      minZoom={0.1}
      maxZoom={still ? 1.25 : 2}
      fitView
      nodesFocusable={!still}
      panOnDrag={!still}
      zoomOnScroll={!still}
      zoomOnPinch={!still}
      zoomOnDoubleClick={!still}
      preventScrolling={!still}
      aria-label={label}
      style={{ background: "transparent" }}
    >
      {!still && <Controls showInteractive={false} />}
      <Painted tracks={tracks.length} onPainted={painted} />
    </ReactFlow>
  );
};

/** One vertical line with stations: the phone view and the accessible equivalent of the map. */
export const StationList = ({ stations, label }: { stations: Station[]; label: string }) => (
  <ol aria-label={label} style={{ listStyle: "none", margin: 0, padding: 0 }}>
    {stations.map((s, i) => (
      <li key={s.id} style={{ display: "flex", gap: 12, position: "relative", minHeight: 48 }}>
        {i < stations.length - 1 && (
          <span
            aria-hidden="true"
            style={{
              position: "absolute",
              insetInlineStart: 9,
              top: 24,
              bottom: 0,
              width: 6,
              background: lineColour(s.stage),
            }}
          />
        )}
        <StationMark state={s.state} stage={s.stage} />
        <span>
          {s.title} <small style={{ color: "var(--mr-ink-soft)" }}>{s.stateLabel}</small>
        </span>
      </li>
    ))}
  </ol>
);
