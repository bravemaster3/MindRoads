import { StationMark, lineColour, type StationState } from "@mindroads/ui";
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";

export interface SkillStep {
  id: string;
  title: string;
  /** Its place in the whole roadmap, counting from 1. */
  number: number;
  /** One short line below the title, such as the time it takes. */
  note: string;
  state: StationState;
  stateLabel: string;
  topics: readonly { id: string; label: string }[];
}
export interface SkillStage {
  id: string;
  title: string;
  steps: readonly SkillStep[];
}
interface Link {
  from: string;
  to: string;
}

const WIDEST = 3;
/**
 * Steps that do not need each other stand side by side, so a learner sees where the road is free.
 * A step always comes below the steps it needs.
 */
export const rowsOf = (ids: readonly string[], links: readonly Link[]): string[][] => {
  const here = new Set(ids);
  const needs = Map.groupBy(
    links.filter((l) => here.has(l.from) && here.has(l.to)),
    (l) => l.to,
  );
  const depths = new Map<string, number>();
  const depth = (id: string, seen: ReadonlySet<string>): number => {
    const known = depths.get(id);
    if (known !== undefined) return known;
    // The format refuses circles. This only keeps a wrong caller from hanging the page.
    if (seen.has(id)) return 0;
    const below = new Set(seen).add(id);
    const own = Math.max(0, ...(needs.get(id) ?? []).map((l) => depth(l.from, below) + 1));
    depths.set(id, own);
    return own;
  };
  const rows: string[][] = [];
  for (const id of ids) (rows[depth(id, new Set())] ??= []).push(id);
  return rows
    .filter(Boolean)
    .flatMap((row) =>
      Array.from({ length: Math.ceil(row.length / WIDEST) }, (_, i) =>
        row.slice(i * WIDEST, (i + 1) * WIDEST),
      ),
    );
};

/** Between two rows: every link, and enough extra lines that nothing on the road hangs loose. */
export const connect = (
  upper: readonly string[],
  lower: readonly string[],
  links: readonly Link[],
): [string, string][] => {
  const lines = links
    .filter((l) => upper.includes(l.from) && lower.includes(l.to))
    .map((l): [string, string] => [l.from, l.to]);
  const nearest = (row: readonly string[], i: number, of: number) =>
    row[Math.min(row.length - 1, Math.floor(((i + 0.5) / of) * row.length))]!;
  lower.forEach((id, i) => {
    if (!lines.some(([, to]) => to === id)) lines.push([nearest(upper, i, lower.length), id]);
  });
  upper.forEach((id, i) => {
    if (!lines.some(([from]) => from === id)) lines.push([id, nearest(lower, i, upper.length)]);
  });
  return lines;
};

interface Drawn {
  path: string;
  colour: string;
  branch: boolean;
  done: boolean;
}

/**
 * The whole roadmap as one road on the page. It scrolls with the page, so there is nothing to
 * pan or zoom, and it is a real list for a keyboard and a screen reader. The lines are measured
 * from the finished layout.
 */
export const SkillMap = ({
  stages,
  links,
  label,
  onOpen,
}: {
  stages: readonly SkillStage[];
  links: readonly Link[];
  label: string;
  onOpen: (step: string, topic?: string) => void;
}) => {
  const root = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState<Drawn[]>([]);
  const rows = useMemo(
    () =>
      stages.map((s) =>
        rowsOf(
          s.steps.map((x) => x.id),
          links,
        ),
      ),
    [stages, links],
  );

  useLayoutEffect(() => {
    const box = root.current;
    if (!box) return;
    const measure = () => {
      const origin = box.getBoundingClientRect();
      const find = (id: string) => {
        const r = box.querySelector(`[data-step="${id}"]`)!.getBoundingClientRect();
        return {
          left: r.left - origin.left,
          right: r.right - origin.left,
          top: r.top - origin.top,
          bottom: r.bottom - origin.top,
          middle: (r.left + r.right) / 2 - origin.left,
        };
      };
      const all = rows.flatMap((stage, i) => stage.map((row) => ({ row, stage: i })));
      const state = new Map(stages.flatMap((s) => s.steps.map((x) => [x.id, x.state] as const)));
      const column = getComputedStyle(box).getPropertyValue("--column").trim() === "1";
      const drawn: Drawn[] = [];
      const add = (path: string, stage: number, branch: boolean, done: boolean) =>
        drawn.push({ path, colour: lineColour(stage), branch, done });
      if (column) {
        const order = all.flatMap(({ row, stage }) => row.map((id) => ({ id, stage })));
        const rtl = getComputedStyle(box).direction === "rtl";
        const x = (p: ReturnType<typeof find>) => (rtl ? p.right - 28 : p.left + 28);
        order.slice(1).forEach(({ id, stage }, i) => {
          const [a, b] = [find(order[i]!.id), find(id)];
          add(`M${x(a)} ${a.bottom}V${b.top}`, stage, false, state.get(order[i]!.id) === "done");
        });
      } else
        all.slice(1).forEach(({ row, stage }, i) => {
          for (const [from, to] of connect(all[i]!.row, row, links)) {
            const [a, b] = [find(from), find(to)];
            const half = (a.bottom + b.top) / 2;
            add(
              `M${a.middle} ${a.bottom}C${a.middle} ${half} ${b.middle} ${half} ${b.middle} ${b.top}`,
              stage,
              false,
              state.get(from) === "done",
            );
          }
        });
      stages.forEach((s, stage) => {
        for (const step of s.steps) {
          const from = find(step.id);
          for (const chip of box.querySelectorAll(`[data-topic-of="${step.id}"]`)) {
            const r = chip.getBoundingClientRect();
            const y = (r.top + r.bottom) / 2 - origin.top;
            const [left, right] = [r.left - origin.left, r.right - origin.left];
            const beside = left > from.right || right < from.left;
            const end = left > from.right ? left : right < from.left ? right : null;
            if (!beside || end === null) continue;
            const start = left > from.right ? from.right : from.left;
            const half = (start + end) / 2;
            const y0 = (from.top + from.bottom) / 2;
            add(`M${start} ${y0}C${half} ${y0} ${half} ${y} ${end} ${y}`, stage, true, false);
          }
        }
      });
      setLines(drawn);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(box);
    // Letters change the size of the boxes when the fonts arrive.
    void document.fonts.ready.then(measure);
    return () => watch.disconnect();
  }, [rows, stages, links]);

  return (
    <div ref={root} className="mr-skill" role="group" aria-label={label}>
      <svg aria-hidden="true" className="mr-skill-lines">
        {lines.map((l, i) => (
          <path
            key={i}
            d={l.path}
            stroke={l.colour}
            data-branch={l.branch}
            data-done={l.done}
            fill="none"
          />
        ))}
      </svg>
      {stages.map((stage, i) => (
        <section key={stage.id} style={{ "--line": lineColour(i) } as CSSProperties}>
          <h2>
            <span>{stage.title}</span>
          </h2>
          {rows[i]!.map((row, at) => {
            return (
              <ul
                key={row[0]}
                className="mr-skill-row"
                data-count={row.length}
                data-side={(i + at) % 2}
              >
                {row.map((id) => {
                  const step = stage.steps.find((s) => s.id === id)!;
                  return (
                    <li key={id}>
                      <button
                        type="button"
                        className="mr-skill-step"
                        data-step={id}
                        data-state={step.state}
                        aria-haspopup="dialog"
                        onClick={() => onOpen(id)}
                      >
                        <StationMark state={step.state} stage={i} />
                        <span>
                          <strong>
                            <span className="mr-stepnumber">{step.number}.</span> {step.title}
                          </strong>
                          <small>{step.note}</small>
                          <span className="mr-hidden"> {step.stateLabel}</span>
                        </span>
                      </button>
                      {step.topics.length > 0 && (
                        <ul className="mr-skill-topics">
                          {step.topics.map((topic) => (
                            <li key={topic.id}>
                              <button
                                type="button"
                                data-topic-of={id}
                                aria-haspopup="dialog"
                                onClick={() => onOpen(id, topic.id)}
                              >
                                {topic.label}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            );
          })}
        </section>
      ))}
    </div>
  );
};
