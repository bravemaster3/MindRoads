import { expect, it } from "vitest";
import { cutsOf, lookUp } from "./dictionary.ts";

const PAGES: Record<string, Record<string, string>> = {
  "en.wiktionary": {
    hjärtsvikt:
      "==Swedish==\n===Noun===\n{{sv-noun|c}}\n\n# {{lb|sv|pathology}} [[heart]] [[failure]]",
    behandla: "==Danish==\n# wrong\n==Swedish==\n# to [[treat|treat]]<ref>x</ref>\n#: example",
    behandlas: "==Swedish==\n# {{verb form of|sv|behandla||pass|inf}}",
    oro: "==Swedish==\n# [[worry]]",
    oros: "==Swedish==\n# {{noun form of|sv|oro||gen}}",
    anmälan: "==Swedish==\n# a [[report]]",
    hand: "==English==\n# A part\n* French: {{t+|fr|main|f}}",
  },
  "sv.wiktionary": { behandla: "*franska: {{ö+|fr|traiter}}, {{ö|de|behandeln}}" },
  "fr.wiktionary": { behandlas: "== {{langue|sv}} ==\n# ''Forme dérivée de'' [[behandla]]." },
};
const look = async (expressions: string[], from: string, to: string, offline = false) => {
  const asked: URL[] = [];
  const answer = lookUp(
    { expressions, from, to },
    {
      fetchPage: (address) => {
        const url = new URL(address);
        asked.push(url);
        if (offline) return Promise.reject(new Error("offline"));
        const site = url.hostname.replace(".org", "");
        const pages = url.searchParams
          .get("titles")!
          .split("|")
          .map((title) => {
            const content = PAGES[site]?.[title];
            if (site === "sv.wikipedia" && title === "akut hjärtsvikt")
              return { title, langlinks: [{ title: "Insuffisance aiguë (médecine)" }] };
            return content
              ? { title, revisions: [{ slots: { main: { content } } }] }
              : { title, missing: true };
          });
        return Promise.resolve({
          url: address,
          contentType: "application/json",
          fetchedAt: "",
          body: JSON.stringify({ query: { pages } }),
        });
      },
    },
  );
  return { answer: await answer, asked };
};

it("prefers the longest expression, and the language that was asked for", async () => {
  const { answer } = await look(["akut hjärtsvikt", "hjärtsvikt"], "sv", "fr");
  expect(answer.whole).toMatchObject({
    expression: "akut hjärtsvikt",
    words: ["insuffisance aiguë"],
    source: "Wikipedia",
  });
  // English is better than nothing, and says that it is English.
  expect((await look(["Hjärtsvikt"], "sv", "fr")).answer.whole).toMatchObject({
    words: ["heart failure"],
    language: "en",
  });
});
it("goes from a form to the word itself", async () => {
  expect((await look(["Behandlas"], "sv", "fr")).answer.whole).toMatchObject({
    expression: "Behandlas",
    base: "behandla",
    words: ["traiter"],
    language: "fr",
  });
  expect((await look(["behandlas"], "sv", "en")).answer.whole?.words).toEqual(["to treat"]);
});
it("reads the translations on an English page", async () => {
  expect((await look(["hand"], "en", "fr")).answer.whole?.words).toEqual(["main"]);
});
it("shows the halves of a long word that nobody has", async () => {
  const { answer } = await look(["orosanmälan"], "sv", "en");
  expect(answer.whole).toBeNull();
  expect(answer.parts.map((x) => [x.expression, x.words[0]])).toEqual([
    ["oros", "worry"],
    ["anmälan", "a report"],
  ]);
  expect(cutsOf("läkemedelsverket")).toContainEqual(["läkemedel", "verket"]);
});
it("says so when nothing answered, and never makes a server name of something else", async () => {
  await expect(look(["hand"], "en", "fr", true)).rejects.toThrow("offline");
  expect((await look(["hand"], "en", "en")).asked).toEqual([]);
});
