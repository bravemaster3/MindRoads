import { evaluate, parseExpression, type Expression, type Visual } from "@mindroads/format";
import { lineColour } from "@mindroads/ui";
import { useId, useMemo, useState } from "react";

type Spec = Extract<Visual, { type: "plot" }>;
const [WIDTH, HEIGHT] = [400, 280];
const AREA = { left: 48, right: 12, top: 10, bottom: 42 };
const SAMPLES = 400;
/** A second signal besides colour. */
const DASHES = [undefined, "10 5", "2 5", "12 4 2 4"];

export const ticks = (low: number, high: number, wanted = 5): number[] => {
  const rough = (high - low) / wanted;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough)!;
  const first = Math.ceil(low / step - 1e-9);
  const count = Math.floor(high / step + 1e-9) - first + 1;
  // Rounding removes tails such as 0.30000000000000004.
  return Array.from({ length: count }, (_, i) => Number(((first + i) * step).toPrecision(12)));
};

/** SVG path of a curve. It breaks where the formula has no value or jumps across the picture. */
export const curvePath = (
  formula: Expression,
  { x, y }: Pick<Spec, "x" | "y">,
  values: Record<string, number>,
  toPage: (x: number, y: number) => [number, number],
): string => {
  const height = y[1] - y[0];
  let path = "";
  let previous: number | null = null;
  for (let i = 0; i <= SAMPLES; i += 1) {
    const at = x[0] + ((x[1] - x[0]) * i) / SAMPLES;
    const value = evaluate(formula, { ...values, x: at });
    if (!Number.isFinite(value)) {
      previous = null;
      continue;
    }
    // Far outside values only need to leave the picture. Huge numbers upset the drawing.
    const near = Math.min(y[1] + height, Math.max(y[0] - height, value));
    const jump = previous !== null && Math.abs(near - previous) > height * 1.5;
    const [px, py] = toPage(at, near);
    path += `${previous === null || jump ? "M" : "L"}${px.toFixed(1)} ${py.toFixed(1)}`;
    previous = near;
  }
  return path;
};

export const PlotView = ({
  visual,
  altText,
  locale,
}: {
  visual: Spec;
  altText: string;
  locale: string;
}) => {
  const id = useId();
  const [values, setValues] = useState(() =>
    Object.fromEntries(visual.sliders.map((s) => [s.key, s.value])),
  );
  const formulas = useMemo(
    () =>
      visual.curves.map((c) =>
        parseExpression(
          c.formula,
          visual.sliders.map((s) => s.key),
        ),
      ),
    [visual],
  );
  const number = useMemo(
    () => new Intl.NumberFormat(locale, { maximumSignificantDigits: 4 }),
    [locale],
  );
  const { x, y } = visual;
  const [right, bottom] = [WIDTH - AREA.right, HEIGHT - AREA.bottom];
  const toPage = (px: number, py: number): [number, number] => [
    AREA.left + ((px - x[0]) / (x[1] - x[0])) * (right - AREA.left),
    bottom - ((py - y[0]) / (y[1] - y[0])) * (bottom - AREA.top),
  ];
  return (
    <div style={{ maxWidth: 560 }}>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={altText}
        style={{ display: "block", width: "100%", direction: "ltr" }}
        fontSize="13"
        fill="var(--mr-ink)"
      >
        <clipPath id={`${id}-area`}>
          <rect x={AREA.left} y={AREA.top} width={right - AREA.left} height={bottom - AREA.top} />
        </clipPath>
        {ticks(x[0], x[1]).map((t) => (
          <g key={`x${t}`}>
            <path
              d={`M${toPage(t, 0)[0]} ${AREA.top}V${bottom}`}
              stroke="var(--mr-rule)"
              strokeOpacity={t === 0 ? 1 : 0.3}
            />
            <text x={toPage(t, 0)[0]} y={bottom + 16} textAnchor="middle">
              {number.format(t)}
            </text>
          </g>
        ))}
        {ticks(y[0], y[1]).map((t) => (
          <g key={`y${t}`}>
            <path
              d={`M${AREA.left} ${toPage(0, t)[1]}H${right}`}
              stroke="var(--mr-rule)"
              strokeOpacity={t === 0 ? 1 : 0.3}
            />
            <text x={AREA.left - 6} y={toPage(0, t)[1] + 4} textAnchor="end">
              {number.format(t)}
            </text>
          </g>
        ))}
        <text x={(AREA.left + right) / 2} y={HEIGHT - 6} textAnchor="middle">
          {visual.xLabel}
        </text>
        <g clipPath={`url(#${id}-area)`} fill="none" strokeWidth="3">
          {formulas.map((f, i) => (
            <path
              key={i}
              d={curvePath(f, visual, values, toPage)}
              stroke={lineColour(i)}
              strokeDasharray={DASHES[i]}
            />
          ))}
        </g>
      </svg>
      <ul className="mr-legend">
        {visual.curves.map((c, i) => (
          <li key={i}>
            <svg width="36" height="8" aria-hidden="true">
              <path
                d="M0 4H36"
                stroke={lineColour(i)}
                strokeWidth="3"
                strokeDasharray={DASHES[i]}
              />
            </svg>
            {c.label} ({visual.yLabel})
          </li>
        ))}
      </ul>
      {visual.sliders.map((s) => (
        <label key={s.key} className="mr-slider">
          <span>
            {s.label}: <output>{number.format(values[s.key]!)}</output>
          </span>
          <input
            type="range"
            min={s.min}
            max={s.max}
            step={s.step}
            value={values[s.key]}
            onChange={(e) => {
              const next = e.currentTarget.valueAsNumber;
              setValues((v) => ({ ...v, [s.key]: next }));
            }}
          />
        </label>
      ))}
    </div>
  );
};
