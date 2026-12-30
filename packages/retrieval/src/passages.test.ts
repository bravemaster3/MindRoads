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
it("finds the same article in the learner's language", async () => {
  const asked: string[] = [];
  const pages = [
    { title: "Second", index: 2 },
    {
      title: "Voltage divider",
      index: 1,
      langlinks: [{ lang: "fr", title: "Diviseur de tension" }],
    },
    { title: "Divider (disambiguation)", index: 3 },
  ];
  const wikipedia = openConnectors({
    fetchPage: (url) => {
      asked.push(url);
      const body = JSON.stringify({ query: { pages } });
      return Promise.resolve({ url, contentType: "", fetchedAt: "", body });
    },
  }).find((c) => c.id === "wikipedia");
  const found = await wikipedia!.search("divider", "fr-CA", 2);
  expect(asked[0]).toContain("lllang=fr");
  expect(found.map((f) => f.url)).toEqual([
    "https://en.wikipedia.org/wiki/Voltage_divider",
    "https://en.wikipedia.org/wiki/Second",
  ]);
  expect(found[0]!.translation!.url).toBe("https://fr.wikipedia.org/wiki/Diviseur_de_tension");
  // Odd input never becomes the name of a server.
  await expect(wikipedia!.search("x", "evil.example/", 1)).rejects.toThrow();
  expect(asked).toHaveLength(1);
});
