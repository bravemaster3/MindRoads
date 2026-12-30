import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
const themeOf = (selector: string) => {
  const block = css.slice(css.indexOf(`${selector} {`)).split("}")[0]!;
  return Object.fromEntries(
    [...block.matchAll(/--mr-([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1]!, m[2]!]),
  );
};
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number];
  return (high + 0.05) / (low + 0.05);
};

it.each([1, 2, 3, 4, 5, 6])("white text on cover %i is readable", (n) => {
  const light = themeOf('[data-theme="light"]');
  expect(contrast(light["on-cover"]!, light[`cover-${n}`]!)).toBeGreaterThanOrEqual(4.5);
});

describe.each([
  ["light", themeOf('[data-theme="light"]')],
  ["dark", themeOf('[data-theme="dark"]')],
])("%s theme", (_, theme) => {
  const text = ["ink", "ink-soft", "accent", "good", "warning", "error", "info"];
  it.each(text.flatMap((t) => ["paper", "surface", "sunken"].map((b) => [t, b])))(
    "%s on %s is readable (4.5 to 1)",
    (t, b) => expect(contrast(theme[t]!, theme[b]!)).toBeGreaterThanOrEqual(4.5),
  );
  it.each(["accent", "accent-strong"])("button text on %s is readable", (b) =>
    expect(contrast(theme["on-accent"]!, theme[b]!)).toBeGreaterThanOrEqual(4.5),
  );
  it.each(["rule", "line-1", "line-2", "line-3", "line-4", "line-5", "line-6"])(
    "%s is visible (3 to 1)",
    (t) => {
      expect(contrast(theme[t]!, theme["paper"]!)).toBeGreaterThanOrEqual(3);
      expect(contrast(theme[t]!, theme["surface"]!)).toBeGreaterThanOrEqual(3);
    },
  );
});
