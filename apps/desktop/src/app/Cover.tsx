import type { Content } from "@mindroads/format";
import { doneCount, useProgress } from "./progress.ts";

/** Every roadmap keeps one colour. It follows from the id, so it is the same on every device. */
const numberOf = (id: string) =>
  Array.from(id).reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 0x01000193), 0x811c9dc5) >>> 1;
export const coverColour = (id: string) => `var(--mr-cover-${(numberOf(id) % 6) + 1})`;

/** The road itself as the picture: one station per step, filled as far as the learner came. */
export const RoadArt = ({ content }: { content: Content }) => (
  <Stations
    id={content.roadmap.id}
    count={Object.keys(content.steps).length}
    done={doneCount(content, useProgress())}
  />
);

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
