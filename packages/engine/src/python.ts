import type { Step } from "@mindroads/format";

/** Words that may stand right behind a string without a space, as in `"a"if x else "b"`. */
const KEYWORDS = new Set(["and", "as", "else", "for", "if", "in", "is", "not", "or"]);
const isLetter = (text: string | undefined) => text !== undefined && /\p{L}/u.test(text);

/**
 * Reads Python only as far as its strings go. "broken" means that Python would refuse one of them.
 * With "mend", a line break in a short string becomes \n, and an apostrophe inside a word gets its
 * backslash.
 */
const scan = (source: string, mend: boolean): { text: string; broken: boolean } => {
  let text = "";
  let broken = false;
  let i = 0;
  while (i < source.length) {
    const char = source[i]!;
    if (char === "#") {
      const end = source.indexOf("\n", i);
      const stop = end < 0 ? source.length : end;
      text += source.slice(i, stop);
      i = stop;
      continue;
    }
    if (char !== "'" && char !== '"') {
      text += char;
      i += 1;
      continue;
    }
    const long = char.repeat(3);
    const prefix = /(?<![\p{L}\p{N}_])[a-z]{1,2}$/iu.exec(text)?.[0].toLowerCase() ?? "";
    if (source.startsWith(long, i)) {
      let end = i + 3;
      while (end < source.length && !source.startsWith(long, end))
        end += source[end] === "\\" ? 2 : 1;
      if (end >= source.length) broken = true;
      text += source.slice(i, end + 3);
      i = end + 3;
      continue;
    }
    text += char;
    i += 1;
    let closed = false;
    while (i < source.length) {
      const c = source[i]!;
      if (c === "\\") {
        text += source.slice(i, i + 2);
        i += 2;
      } else if (c === "{" && prefix.includes("f") && source[i + 1] !== "{") {
        // Newer versions of Python allow the same quotes again between the braces.
        const inner = /^\{[^{}\n]*\}/.exec(source.slice(i))?.[0] ?? c;
        text += inner;
        i += inner.length;
      } else if (c === "\n") {
        // In a raw string \n would be two characters and not a new line.
        if (!mend || prefix.includes("r")) break;
        text += "\\n";
        i += 1;
      } else if (c === char) {
        const word = /^[\p{L}\p{N}_]+/u.exec(source.slice(i + 1))?.[0];
        const apostrophe = mend && c === "'" && isLetter(source[i - 1]) && isLetter(word?.[0]);
        if (apostrophe && !prefix.includes("r")) {
          text += "\\'";
          i += 1;
          continue;
        }
        if (word && !KEYWORDS.has(word)) broken = true;
        text += c;
        i += 1;
        closed = true;
        break;
      } else {
        text += c;
        i += 1;
      }
    }
    if (!closed) broken = true;
  }
  return { text, broken };
};

/**
 * Models mean \n inside a string and write a real line break, or forget that the apostrophe of
 * "d'eau" ends the string. Python refuses both. Only code that is surely broken is touched, and
 * only when it is whole afterwards.
 */
export const mendCode = (language: string, source: string): string => {
  if (!["python", "py"].includes(language) || !scan(source, false).broken) return source;
  const { text } = scan(source, true);
  return scan(text, false).broken ? source : text;
};

export const mendStep = (step: Step): Step => {
  let changed = false;
  const blocks = step.blocks.map((b) => {
    if (b.type !== "visual" || b.visual.type !== "code") return b;
    const source = mendCode(b.visual.language, b.visual.source);
    if (source === b.visual.source) return b;
    changed = true;
    return { ...b, visual: { ...b.visual, source } };
  });
  return changed ? { ...step, blocks } : step;
};
