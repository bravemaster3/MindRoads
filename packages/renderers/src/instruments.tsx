import { isBlackKey, midiOf, type Visual } from "@mindroads/format";
import { Button } from "@mindroads/ui";
import type { Say } from "./labels.ts";
import { playNotes } from "./sound.ts";

type Of<T extends Visual["type"]> = Extract<Visual, { type: T }>;
const KEY = { width: 28, height: 110, black: 18, blackHeight: 66 };

/** Every key sounds when it is touched. The button plays the marked keys, for the keyboard too. */
export const KeyboardView = ({
  visual,
  altText,
  say,
}: {
  visual: Of<"keyboard">;
  altText: string;
  say: Say;
}) => {
  const [low, high] = [midiOf(visual.from), midiOf(visual.to)];
  const pressed = new Map(visual.pressed.map((p) => [midiOf(p.note), p]));
  const all = Array.from({ length: high - low + 1 }, (_, i) => low + i);
  const whitesBelow = (midi: number) => all.filter((m) => m < midi && !isBlackKey(m)).length;
  const whites = whitesBelow(high + 1);
  const keys = all.map((midi) => {
    const black = isBlackKey(midi);
    const x = whitesBelow(midi) * KEY.width - (black ? KEY.black / 2 : 0);
    return { midi, black, x, press: pressed.get(midi) };
  });
  const width = whites * KEY.width;
  return (
    <>
      <div className="mr-scroll" role="group" tabIndex={0} aria-label={altText}>
        <svg
          viewBox={`-1 -1 ${width + 2} ${KEY.height + 24}`}
          aria-hidden="true"
          style={{ display: "block", width: "100%", minWidth: width, maxWidth: width * 1.6 }}
          fontSize="13"
          textAnchor="middle"
        >
          {[false, true].map((black) =>
            keys
              .filter((k) => k.black === black)
              .map(({ midi, x, press }) => {
                const w = black ? KEY.black : KEY.width;
                const h = black ? KEY.blackHeight : KEY.height;
                return (
                  <g key={midi} className="mr-key" onClick={() => playNotes([midi])}>
                    <rect
                      x={x}
                      width={w}
                      height={h}
                      rx="3"
                      fill={black ? "#26231e" : "#fdfaf3"}
                      stroke="#8a8271"
                    />
                    {press && (
                      <>
                        <circle
                          cx={x + w / 2}
                          cy={h - 16}
                          r={black ? 8 : 11}
                          fill="#2446d8"
                          stroke="#fdfaf3"
                        />
                        <text x={x + w / 2} y={h - 11.5} fill="#fdfaf3" fontWeight="bold">
                          {press.finger}
                        </text>
                      </>
                    )}
                  </g>
                );
              }),
          )}
          {keys
            .filter((k) => k.press && !k.black)
            .map((k) => (
              <text
                key={k.midi}
                x={k.x + KEY.width / 2}
                y={KEY.height + 17}
                fill="var(--mr-ink)"
                fontWeight="bold"
              >
                {k.press!.note.slice(0, -1)}
              </text>
            ))}
        </svg>
      </div>
      {pressed.size > 0 && (
        <Button onClick={() => playNotes([...pressed.keys()])}>{say("visual.play")}</Button>
      )}
    </>
  );
};

const GAP = 30;
export const FretboardView = ({
  visual: { strings, firstFret, frets, dots, muted },
  altText,
  say,
}: {
  visual: Of<"fretboard">;
  altText: string;
  say: Say;
}) => {
  const [left, top] = [44, 30];
  const width = (strings.length - 1) * GAP;
  const height = frets * GAP;
  const x = (string: number) => left + string * GAP;
  return (
    <svg
      viewBox={`0 0 ${left + width + 24} ${top + height + 26}`}
      role="img"
      aria-label={altText}
      style={{ display: "block", width: "100%", maxWidth: (left + width + 24) * 1.4 }}
      fontSize="13"
      textAnchor="middle"
      fill="var(--mr-ink)"
    >
      <title>{altText}</title>
      {Array.from({ length: frets + 1 }, (_, i) => (
        <path
          key={i}
          d={`M${left} ${top + i * GAP}h${width}`}
          stroke="var(--mr-ink)"
          // The nut, only where the neck begins.
          strokeWidth={i === 0 && firstFret === 1 ? 5 : 1}
        />
      ))}
      {firstFret > 1 && (
        <text x={left - 26} y={top + GAP / 2 + 5}>
          {say("visual.fret", { number: firstFret })}
        </text>
      )}
      {strings.map((note, i) => (
        <g key={i}>
          <path d={`M${x(i)} ${top}v${height}`} stroke="var(--mr-ink)" strokeWidth="1.5" />
          <text x={x(i)} y={top + height + 18}>
            {note.slice(0, -1)}
          </text>
          {muted.includes(i) && (
            <path d={`M${x(i) - 5} 11l10 10m0-10l-10 10`} stroke="var(--mr-ink)" strokeWidth="2" />
          )}
        </g>
      ))}
      {dots.map((d, i) =>
        d.fret === 0 ? (
          <circle
            key={i}
            cx={x(d.string)}
            cy="16"
            r="6"
            fill="none"
            stroke="var(--mr-ink)"
            strokeWidth="2"
          />
        ) : (
          <g key={i}>
            <circle
              cx={x(d.string)}
              cy={top + (d.fret - firstFret + 0.5) * GAP}
              r="11"
              fill="var(--mr-accent)"
            />
            <text
              x={x(d.string)}
              y={top + (d.fret - firstFret + 0.5) * GAP + 4.5}
              fill="var(--mr-on-accent)"
              fontWeight="bold"
            >
              {d.finger}
            </text>
          </g>
        ),
      )}
    </svg>
  );
};
