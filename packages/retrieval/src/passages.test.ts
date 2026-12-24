import { expect, it } from "vitest";
import { chunksOf, rank, wordsOf } from "./passages.ts";
import { openConnectors } from "./search.ts";

const page = (sourceId: string, text: string) => ({ sourceId, title: sourceId, text });
const long = (words: string) => `${words} `.repeat(Math.ceil(200 / words.length));

it("puts the passage about the question first, and no page decides alone", () => {
  const chunks = [
    ...chunksOf(page("cooking", long("Simmer the sauce slowly in a wide pan."))),
    ...Array.from({ length: 5 }, () =>
      chunksOf(page("divider", long("A voltage divider uses two resistors."))),
    ).flat(),
  ];
  const best = rank("voltage divider resistor", chunks, 5);
  expect(best.map((c) => c.sourceId)).toEqual(["divider", "divider"]);
});
it("finds words in scripts without spaces", () => {
  expect(wordsOf("電圧を測る").length).toBeGreaterThan(1);
});
it("never asks a server whose name comes from odd input", async () => {
  const asked: string[] = [];
  const [wikipedia] = openConnectors({
    fetchPage: (url) => {
      asked.push(new URL(url).hostname);
      return Promise.resolve({ url, contentType: "", fetchedAt: "", body: "{}" });
    },
  });
  await wikipedia!.search("x", "fr-CA", 1);
  expect(asked).toEqual(["fr.wikipedia.org"]);
  await expect(wikipedia!.search("x", "evil.example/", 1)).rejects.toThrow();
  expect(asked).toHaveLength(1);
});
