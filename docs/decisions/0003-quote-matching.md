# 0003: Quote matching in code (Phase 0, experiment b)

Date: 2026-12-23. State: accepted.

**Question.** Can code alone decide whether a quote really occurs in a page, in several languages?

**Method.** 20 real pages: four each in English, French, Swedish, Arabic and Japanese. 18 come from Wikipedia or Wikibooks, one from NASA, one from Project Gutenberg. For each kind of change, up to 40 quotes per page were cut from the page and altered. Run it with `pnpm eval:quotes --wrong`. Page text is cached outside the repository.

**Rule tested.** Compare words, numbers and symbols in order, ignoring spacing, case and punctuation. "Exact" means all are equal. "Close" allows a small share of words to differ in their ending or accents. Words may never be added, dropped or replaced, and numbers may never differ.

| Quotes that must be found             | Found      |
| ------------------------------------- | ---------- |
| Copied exactly                        | 798 of 800 |
| Spacing, case and quote marks changed | 799 of 800 |
| Different Unicode form                | 799 of 800 |
| Final punctuation missing             | 798 of 800 |

The misses are Japanese test quotes with fewer than four words left, which the rule refuses on purpose.

| Quotes that must be refused                | Refused    |
| ------------------------------------------ | ---------- |
| From another page in the same language     | 800 of 800 |
| One digit changed                          | 791 of 791 |
| Negation removed                           | 799 of 799 |
| One word removed                           | 522 of 522 |
| One word replaced by another from the page | 302 of 303 |

The one accepted replacement was `Sverige` and `Sveriges`, the same word with another ending.

| Share of words that may differ | Changed ending accepted | Replaced word refused |
| ------------------------------ | ----------------------- | --------------------- |
| 0.05                           | 293 of 617              | 314 of 314            |
| **0.10**                       | **562 of 617**          | **298 of 298**        |
| 0.15                           | 622 of 623              | 313 of 314            |
| 0.25                           | 621 of 621              | 309 of 311            |

**Decision.** Use 0.10. At 0.15 an earlier run accepted `Viola` for `Violin`. The app always shows the page's words, never the model's version.

**Speed.** About 2 ms per quote. Reading a page into text is much slower than matching, so keep the extracted text.

**Limits**

- The altered quotes were made by a script. Real model mistakes may look different, so Phase 2 must repeat this with quotes from models.
- A quote that stops early is still a real quote. In Japanese the negation often stands at the end, so a short quote can hide it. The judge therefore receives the whole surrounding line.
- A match proves that the words exist. It does not prove that they support the claim.
- PDF text was not tested.
