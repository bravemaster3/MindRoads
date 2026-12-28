import { evaluate, parseExpression } from "@mindroads/format";

/** Arithmetic in a text, worked out by code. A model writes "15 * (2 / 8) = 10" without a blink. */
const PREFIX: Readonly<Record<string, string>> = {
  G: "e9",
  M: "e6",
  k: "e3",
  m: "e-3",
  µ: "e-6",
  μ: "e-6",
  u: "e-6",
  n: "e-9",
  p: "e-12",
};
const UNIT = "(?:Ω|Ω|ohms?|Ohms?|V|A|W|Hz|F|H|s|J|N|Pa)(?![\\p{L}\\d])";

/** Text and LaTeX as a program can read it. Units keep only what they do to the number. */
export const plainSum = (text: string): string =>
  text
    .replace(/\\(?:text|mathrm|textbf|operatorname)\s*\{([^{}]*)\}/g, "$1")
    .replace(/\\[td]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "(($1)/($2))")
    .replace(/\\sqrt\s*\{([^{}]*)\}/g, "sqrt($1)")
    .replace(/\\(?:Omega|ohm)\b/g, "Ω")
    .replace(/\\mu\s*/g, "µ")
    .replace(/\\(?:times|cdot)(?![a-z])|[×·⋅]/g, "*")
    .replace(/\\approx(?![a-z])/g, "≈")
    .replace(/\\(?:left|right|,|;|!|quad|\s)/g, " ")
    .replace(/÷/g, "/")
    .replace(/−/g, "-")
    .replace(/[$`]|\*\*/g, "")
    // 1,000 in English, and 0,5 elsewhere.
    .replace(/(\d),(?=\d{3}(?!\d))/g, "$1")
    .replace(/(\d),(?=\d)/g, "$1.")
    .replace(
      new RegExp(`(\\d(?:\\.\\d+)?)\\s*([GMkmµμunp])\\s*(?:${UNIT})`, "gu"),
      (_, n: string, p: string) => `${n}${PREFIX[p]!}`,
    )
    .replace(new RegExp(`(?<=\\d)\\s*(?:${UNIT})`, "gu"), "")
    .replace(/(\d(?:\.\d+)?)\s*(?:\\?%)/g, "($1/100)")
    .replace(/\{|\}/g, (x) => (x === "{" ? "(" : ")"));

const valueOf = (text: string): number | null => {
  try {
    const value = evaluate(parseExpression(text.trim()), {});
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
};
const CHARACTER = /[\d.\s+\-*/^()]|(?<=\d)e(?=-?\d)|sqrt|exp|ln/;
/** The longest sum at the end of some words. */
const sumBefore = (text: string): string | null => {
  const [tail] = new RegExp(`(?:${CHARACTER.source})+$`).exec(text) ?? [""];
  // "a = R + 3" ends in a sum that is only a part of it.
  if (
    /[\p{L}_)\]]\s*$/u.test(text.slice(0, text.length - tail.length)) &&
    /^\s*[-+*/^(]/.test(tail)
  )
    return null;
  const sum = tail.trim().replace(/^[.)\s]+/, "");
  return /\d\s*[-+*/^(]|\)\s*[-+*/^]/.test(sum) ? sum : null;
};
const numberAfter = (text: string): { value: number; step: number } | null => {
  const found = /^\s*(-?\d+(?:\.(\d+))?)(?:e(-?\d+))?(?![\d.]*\s*[*/^(+]|\d|\s*-\s*\d)/.exec(text);
  if (!found) return null;
  const scale = 10 ** Number(found[3] ?? 0);
  return { value: Number(found[1]) * scale, step: 10 ** -(found[2]?.length ?? 0) * scale };
};

/** Close enough for a lesson: rounded as it is written, or within one in two hundred. */
export const isNear = (exact: number, said: number, step = 0): boolean =>
  Math.abs(exact - said) <= Math.max(step * 0.51, Math.abs(exact) * 0.005, 1e-12);
/** The same digits with another prefix, such as mA for A. Which unit is meant is not for code. */
const isScaled = (exact: number, said: number, step: number): boolean =>
  exact !== 0 &&
  said !== 0 &&
  [1e-12, 1e-9, 1e-6, 1e-3, 1e-2, 1e2, 1e3, 1e6, 1e9, 1e12].some((x) =>
    isNear(exact * x, said, step),
  );

/** Sums whose result is not true, in words for the model. What cannot be read is left alone. */
export const wrongSums = (text: string): string[] =>
  text.split("\n").flatMap((line) => {
    const parts = plainSum(line).split(/=|≈/);
    return parts.slice(1).flatMap((after, i) => {
      const sum = sumBefore(parts[i]!);
      const said = numberAfter(after);
      const exact = sum && valueOf(sum);
      if (!said || exact === null || exact === "" || typeof exact !== "number") return [];
      return isNear(exact, said.value, said.step) || isScaled(exact, said.value, said.step)
        ? []
        : [`${sum} is ${Number(exact.toPrecision(5))}, and not ${said.value}`];
    });
  });

/** Whether a number stands in a text, in whatever prefix. */
export const isSaid = (value: number, text: string): boolean =>
  [...plainSum(text).matchAll(/(\d+(?:\.(\d+))?)(?:e(-?\d+))?/g)].some((m) => {
    const scale = 10 ** Number(m[3] ?? 0);
    const said = Number(m[1]) * scale;
    const step = 10 ** -(m[2]?.length ?? 0) * scale;
    const exact = Math.abs(value);
    return isNear(exact, said, step) || isScaled(exact, said, step);
  });
