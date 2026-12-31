import type { Visual } from "@mindroads/format";
import { Button, Notice } from "@mindroads/ui";
import { Component, useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ConceptMapView } from "./concept-map.tsx";
import * as draw from "./draw.ts";
import { InlineText } from "./inline.tsx";
import { FretboardView, KeyboardView } from "./instruments.tsx";
import type { Say } from "./labels.ts";
import { PlotView } from "./plot.tsx";
import { IllustrationView, ImageView, MindMapView, TimelineView } from "./trees.tsx";

export * from "./transit-map.tsx";
export * from "./skill-map.tsx";
export * from "./step-view.tsx";
export * from "./labels.ts";
export * from "./pick.ts";
export * from "./word-box.tsx";
export * from "./exam.tsx";
export { InlineText, RichText } from "./inline.tsx";

export interface VisualProps {
  visual: Visual;
  altText: string;
  dark: boolean;
  /** For numbers inside drawings. */
  locale: string;
  say: Say;
  onResult?: (error: string | null) => void;
}

const CompareTableView = ({
  visual,
  altText,
}: {
  visual: Extract<Visual, { type: "compare_table" }>;
  altText: string;
}) => (
  <div className="mr-scroll" role="group" aria-label={altText} tabIndex={0}>
    <table className="mr-table">
      <thead>
        <tr>
          {visual.columns.map((c) => (
            <th key={c} scope="col">
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {visual.rows.map((row, i) => (
          <tr key={i}>
            {row.map((cell, j) => (
              <td key={j}>
                <InlineText text={cell} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const CopyButton = ({ text, say }: { text: string; say: VisualProps["say"] }) => {
  const [copied, setCopied] = useState<boolean | null>(null);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <Button
      onClick={() => {
        navigator.clipboard.writeText(text).then(
          () => setCopied(true),
          () => setCopied(false),
        );
      }}
    >
      <span aria-live="polite">
        {say(copied === null ? "visual.copy" : copied ? "visual.copied" : "visual.copyFailed")}
      </span>
    </Button>
  );
};

const DrawnView = ({ visual, altText, dark, say, onResult }: VisualProps) => {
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
    const ctx = { element, dark, id, altText };
    let live = true;
    let cleanup: (() => void) | undefined;
    const start = async (): Promise<() => void> => {
      switch (visual.type) {
        case "formula":
          return draw.formula(visual, ctx);
        case "sequence":
          return draw.sequence(visual, ctx);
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
  }, [visual, altText, dark, id, onResult]);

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
      {state === "loading" && <p>{say("visual.loading")}</p>}
      {state === "failed" && (
        <Notice tone="warning">
          {say("visual.failed")} {altText}
        </Notice>
      )}
      {/* These name themselves, because they can hold the focus. */}
      {["code", "sequence"].includes(visual.type) ? (
        <div ref={host} hidden={state === "failed"} />
      ) : (
        <div ref={host} role="img" aria-label={altText} hidden={state === "failed"} />
      )}
      {visual.type === "code" && (
        <div className="mr-copy">
          <CopyButton text={visual.source} say={say} />
        </div>
      )}
      {visual.type === "music" && state === "ready" && (
        <Button
          onClick={() => {
            if (!playing) return play();
            tune.current?.stop();
            setPlaying(false);
          }}
        >
          {playing ? say("visual.stop") : say("visual.play")}
        </Button>
      )}
      {soundError && (
        <Notice tone="error">{say("visual.playFailed", { reason: soundError })}</Notice>
      )}
    </>
  );
};

/** Our own components draw at once. They are done when they are on the page. */
const Drawn = ({ children, onDone }: { children: ReactNode; onDone: () => void }) => {
  useEffect(onDone, [onDone]);
  return children;
};
/** A drawing that fails must never take the text around it along. */
class Guard extends Component<
  { fallback: ReactNode; onError: (error: string) => void; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  override componentDidCatch(error: unknown) {
    this.props.onError(String(error));
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const ownView = ({ visual, altText, locale, say }: VisualProps): ReactNode => {
  switch (visual.type) {
    case "compare_table":
      return <CompareTableView visual={visual} altText={altText} />;
    case "mindmap":
      return <MindMapView visual={visual} altText={altText} />;
    case "timeline":
      return <TimelineView visual={visual} altText={altText} />;
    case "plot":
      return <PlotView visual={visual} altText={altText} locale={locale} />;
    case "keyboard":
      return <KeyboardView visual={visual} altText={altText} say={say} />;
    case "fretboard":
      return <FretboardView visual={visual} altText={altText} say={say} />;
    case "illustration":
      return <IllustrationView visual={visual} altText={altText} />;
    case "image":
      return <ImageView visual={visual} altText={altText} say={say} />;
    default:
      return null;
  }
};

export const VisualView = (props: VisualProps) => {
  const { visual, altText, say, onResult } = props;
  const done = useCallback((error: string | null) => onResult?.(error), [onResult]);
  const drawn = useCallback(() => done(null), [done]);
  const own = ownView(props);
  return (
    <Guard
      onError={done}
      fallback={
        <Notice tone="warning">
          {say("visual.failed")} {altText}
        </Notice>
      }
    >
      {own ? (
        <Drawn onDone={drawn}>{own}</Drawn>
      ) : visual.type === "concept_map" || visual.type === "flow" ? (
        <ConceptMapView visual={visual} altText={altText} say={say} onDone={done} />
      ) : (
        <DrawnView {...props} />
      )}
    </Guard>
  );
};
export { videoIdOf } from "./video.tsx";
