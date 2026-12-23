import type { Visual } from "@mindroads/format";
import { Button, Notice } from "@mindroads/ui";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import * as draw from "./draw.ts";
import { TransitMap, type Station, type Track } from "./transit-map.tsx";

export * from "./transit-map.tsx";
export { flowSource } from "./draw.ts";

export interface VisualLabels {
  failed: string;
  loading: string;
  play: string;
  stop: string;
  playFailed: (reason: string) => string;
}
export interface VisualProps {
  visual: Visual;
  altText: string;
  dark: boolean;
  labels: VisualLabels;
  onResult?: (error: string | null) => void;
}

const ConceptMapView = ({
  visual,
  altText,
  onResult,
}: VisualProps & { visual: Extract<Visual, { type: "concept_map" }> }) => {
  const [stations, tracks] = useMemo(
    (): [Station[], Track[]] => [
      visual.nodes.map((n) => ({
        id: n.key,
        title: n.label,
        stage: 0,
        state: "todo",
        stateLabel: "",
      })),
      visual.edges.map(({ from, to }) => ({ from, to })),
    ],
    [visual],
  );
  const ready = useCallback(() => onResult?.(null), [onResult]);
  return (
    <div style={{ height: 260 }}>
      <TransitMap stations={stations} tracks={tracks} label={altText} onReady={ready} />
    </div>
  );
};

const CompareTableView = ({
  visual,
  altText,
  onResult,
}: VisualProps & { visual: Extract<Visual, { type: "compare_table" }> }) => {
  useEffect(() => onResult?.(null), [onResult]);
  return (
    <div style={{ overflowX: "auto" }}>
      <table aria-label={altText} style={{ borderCollapse: "collapse", minWidth: "100%" }}>
        <thead>
          <tr>
            {visual.columns.map((c) => (
              <th key={c} scope="col" style={{ textAlign: "start", padding: 8 }}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visual.rows.map((row, i) => (
            <tr key={i} style={{ borderTop: "1px solid var(--mr-rule)" }}>
              {row.map((cell, j) => (
                <td key={j} style={{ padding: 8 }}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const DrawnView = ({ visual, altText, dark, labels, onResult }: VisualProps) => {
  const host = useRef<HTMLDivElement>(null);
  const tune = useRef<draw.Tune | null>(null);
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [playing, setPlaying] = useState(false);
  const [soundError, setSoundError] = useState<string | null>(null);

  useEffect(() => {
    // A fresh child per run, because the libraries write into it while React owns the parent.
    const element = document.createElement("div");
    host.current?.replaceChildren(element);
    const ctx = { element, dark, id };
    let live = true;
    let cleanup: (() => void) | undefined;
    const start = async (): Promise<() => void> => {
      switch (visual.type) {
        case "formula":
          return draw.formula(visual, ctx);
        case "flow":
          return draw.flow(visual, ctx);
        case "chart":
          return draw.chart(visual, ctx);
        case "geometry":
          return draw.geometry(visual, ctx);
        case "molecule":
          return draw.molecule(visual, ctx);
        case "code":
          return draw.code(visual, ctx);
        case "map":
          return draw.placeMap(visual, ctx);
        case "music":
          tune.current = await draw.music(visual, ctx);
          return tune.current.cleanup;
        default:
          throw new Error(`no drawing function for ${visual.type}`);
      }
    };
    start().then(
      (done) => {
        if (!live) return done();
        cleanup = done;
        setState("ready");
        onResult?.(null);
      },
      (error: unknown) => {
        if (!live) return;
        setState("failed");
        onResult?.(error instanceof Error ? error.message : String(error));
      },
    );
    return () => {
      live = false;
      cleanup?.();
      tune.current = null;
    };
  }, [visual, dark, id, onResult]);

  const play = () => {
    setSoundError(null);
    setPlaying(true);
    tune.current
      ?.play(() => setPlaying(false))
      .catch((error: unknown) => {
        setPlaying(false);
        setSoundError(String(error));
      });
  };
  return (
    <>
      {state === "loading" && <p>{labels.loading}</p>}
      {state === "failed" && (
        <Notice tone="warning">
          {labels.failed} {altText}
        </Notice>
      )}
      {visual.type === "code" ? (
        <div ref={host} hidden={state === "failed"} />
      ) : (
        <div ref={host} role="img" aria-label={altText} hidden={state === "failed"} />
      )}
      {visual.type === "music" && state === "ready" && (
        <Button
          onClick={() => {
            if (!playing) return play();
            tune.current?.stop();
            setPlaying(false);
          }}
        >
          {playing ? labels.stop : labels.play}
        </Button>
      )}
      {soundError && <Notice tone="error">{labels.playFailed(soundError)}</Notice>}
    </>
  );
};

export const VisualView = (props: VisualProps) => {
  const { visual } = props;
  if (visual.type === "concept_map") return <ConceptMapView {...props} visual={visual} />;
  if (visual.type === "compare_table") return <CompareTableView {...props} visual={visual} />;
  return <DrawnView {...props} />;
};
