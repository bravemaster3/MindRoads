import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ReactNode,
} from "react";

export const LINE_COUNT = 6;
export const lineColour = (stage: number) => `var(--mr-line-${(stage % LINE_COUNT) + 1})`;

export const Button = ({
  kind = "secondary",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "primary" | "secondary" | "quiet" }) => (
  <button type="button" className="mr-button" data-kind={kind} {...rest} />
);

/**
 * What a link to the lesson before or after shows: an arrow and the title on one line, and on a
 * narrow screen only the word. The link itself carries the whole text as its label.
 */
export const Way = ({
  to,
  title,
  word,
}: {
  to: "before" | "next";
  title: string;
  word: string;
}) => (
  <span className="mr-way" data-to={to}>
    <span aria-hidden="true">{to === "before" ? "\u2190" : "\u2192"}</span>
    <span className="mr-way-title">{title}</span>
    <span className="mr-way-word">{word}</span>
  </span>
);

/**
 * Help that takes no room: a small "i". It opens with the mouse over it, with the keyboard, or with
 * a tap, because a phone has nothing to hover with.
 */
export const Info = ({ label, children }: { label: string; children: ReactNode }) => {
  const id = useId();
  const box = useRef<HTMLSpanElement>(null);
  const [over, setOver] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [place, setPlace] = useState<CSSProperties>({});
  const open = over || pinned;
  useLayoutEffect(() => {
    const words = box.current?.querySelector<HTMLElement>("[role=tooltip]");
    if (!open || !box.current || !words) return;
    const from = box.current.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = words;
    const { clientWidth, clientHeight } = document.documentElement;
    const below = from.bottom + height < clientHeight;
    setPlace({
      insetBlockStart: below ? from.bottom : Math.max(0, from.top - height),
      left: Math.max(8, Math.min(from.left - 16, clientWidth - width - 8)),
    });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const close = () => {
      setOver(false);
      setPinned(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    const away = (e: Event) => {
      if (!(e.target instanceof Node && box.current?.contains(e.target))) close();
    };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", away);
    // It would stay behind while the page moves.
    document.addEventListener("scroll", away, true);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("scroll", away, true);
    };
  }, [open]);
  return (
    <span
      ref={box}
      className="mr-info"
      onPointerEnter={(e) => e.pointerType === "mouse" && setOver(true)}
      onPointerLeave={() => setOver(false)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setPinned(false)}
    >
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onFocus={(e) => e.currentTarget.matches(":focus-visible") && setOver(true)}
        onBlur={() => setOver(false)}
        onClick={() => setPinned(!pinned)}
      >
        <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
          <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="10" cy="10" r="8.5" />
            <path d="M10 9v5M10 6v.5" />
          </g>
        </svg>
      </button>
      {open && (
        <span role="tooltip" id={id} style={place}>
          <span>{children}</span>
        </span>
      )}
    </span>
  );
};

const TONES = {
  info: "M10 9v5M10 6v.5",
  warning: "M10 5v6M10 14v.5",
  error: "M7 7l6 6M13 7l-6 6",
  good: "M6 10l3 3 5-6",
} as const;
export type Tone = keyof typeof TONES;

/** The shape in the icon differs per tone, so colour is never the only signal. */
export const Notice = ({ tone, children }: { tone: Tone; children: ReactNode }) => (
  <div
    className="mr-notice"
    role={tone === "error" ? "alert" : "status"}
    style={{ "--mr-tone": `var(--mr-${tone})` } as CSSProperties}
  >
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <circle cx="10" cy="10" r="8.5" />
        <path d={TONES[tone]} />
      </g>
    </svg>
    <div>{children}</div>
  </div>
);

export type StationState = "done" | "next" | "todo" | "waiting";

/** Finished: filled. Next: ring with a dot. Not started: empty ring. Not written: dashes. */
export const StationMark = ({ state, stage }: { state: StationState; stage: number }) => (
  <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" style={{ flex: "none" }}>
    <circle
      cx="12"
      cy="12"
      r="9"
      strokeWidth="4"
      {...(state === "waiting" ? { strokeDasharray: "4 5.42" } : {})}
      stroke={lineColour(stage)}
      fill={state === "done" ? lineColour(stage) : "var(--mr-surface)"}
    />
    {state === "next" && <circle cx="12" cy="12" r="3.5" fill="var(--mr-ink)" />}
    {state === "done" && (
      <path d="M8 12l3 3 5-6" fill="none" stroke="var(--mr-surface)" strokeWidth="2" />
    )}
  </svg>
);

/** Every roadmap keeps one colour. It follows from the id, so it is the same on every device. */
const numberOf = (id: string) =>
  Array.from(id).reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 0x01000193), 0x811c9dc5) >>> 1;
export const coverColour = (id: string) => `var(--mr-cover-${(numberOf(id) % 6) + 1})`;

/** A road as the picture of a roadmap: one station per step, filled as far as the learner came. */
export const Stations = ({ id, count, done }: { id: string; count: number; done: number }) => {
  const shown = Math.min(count, 8);
  const turn = numberOf(id) >> 3;
  const at = Array.from({ length: shown }, (_, i) => ({
    x: 30 + (260 * i) / Math.max(1, shown - 1),
    y: 60 + 34 * [0, -1, -1, 1, 0, 1, -1, 0][(i + turn) % 8]!,
  }));
  const path = at
    .map((p, i) => {
      if (i === 0) return `M-20 ${p.y}H${p.x}`;
      const before = at[i - 1]!;
      const [a, b] = [before.x + (p.x - before.x) * 0.3, before.x + (p.x - before.x) * 0.7];
      return `L${a} ${before.y}L${b} ${p.y}L${p.x} ${p.y}`;
    })
    .join("");
  const filled = Math.round((done / Math.max(1, count)) * shown);
  return (
    <svg viewBox="0 0 320 120" aria-hidden="true" className="mr-road">
      <path
        d={`${path}H340`}
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.45"
        strokeWidth="8"
        strokeLinejoin="round"
      />
      {at.map((p, i) => (
        <circle
          key={i}
          cx={p.x}
          cy={p.y}
          r="11"
          fill={i < filled ? "var(--mr-sun)" : "var(--cover)"}
          stroke="currentColor"
          strokeWidth="5"
        />
      ))}
    </svg>
  );
};
