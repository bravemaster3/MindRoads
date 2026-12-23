import { expect, it } from "vitest";
import { flowSource } from "./draw.ts";

it("a label cannot leave its quotes or add a Mermaid instruction", () => {
  const source = flowSource({
    type: "flow",
    direction: "down",
    nodes: [
      { key: "a", label: 'x"]\nclick n_a "javascript:alert(1)"' },
      { key: "end", label: "%%{init: {}}%% <img src=x>" },
    ],
    edges: [{ from: "a", to: "end", label: "|b|" }],
  });
  const lines = source.split("\n");
  expect(lines).toHaveLength(4);
  for (const line of lines.slice(1)) {
    expect(line).not.toMatch(/[<>]\w|%%|javascript:/);
    expect(line.match(/"/g)).toHaveLength(2);
  }
});
