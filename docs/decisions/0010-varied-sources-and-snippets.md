# 0010 Varied sources, and code in every part of a lesson

Date: 2026-12-24. Status: accepted. The owner asked for both.

## Sources

Roadmaps must not rest on Wikipedia alone. Every search now asks these places at the same time, without a key:

| Place                                                             | Kind                                 | How a page is found                       |
| ----------------------------------------------------------------- | ------------------------------------ | ----------------------------------------- |
| Manuals and open textbooks, `packages/retrieval/src/manuals.json` | official, textbook                   | Their own table of contents, ranked by us |
| Wikiversity, Wikibooks                                            | textbook                             | Their search                              |
| Europe PMC, review articles with an open licence                  | paper                                | Its service for programs                  |
| Wikipedia                                                         | encyclopedia                         | Its search                                |
| Works that a Wikipedia article refers to                          | official for public bodies, or other | The list of references, ranked by us      |

- A lesson gets at most two passages from one publisher, unless no other one has something to say.
- Manuals and textbooks count a little more than encyclopedias, and those more than other pages.
- Where a learner could get hurt, works from the references count only when a public body or a university published them.
- Papers are asked only for science, knowledge and crafts. Only reviews in English under CC BY are used, never a single study, and we read the abstract that comes with the answer. The words of the question must all be in the title, so many questions find nothing. That is better than a paper about something else.
- A new manual is one entry in the list: name, subjects, kind, licence, address. The licence is checked at its source, and stays empty when the site does not state it clearly.

## What it gave

Five lessons on four topics with Gemma 4 12B. Too few for a verdict, but every topic now rests on more than Wikimedia.

| Topic            | Facts with support | Pages beyond Wikimedia                          |
| ---------------- | ------------------ | ----------------------------------------------- |
| Geospatial (two) | 4 of 6             | PostGIS, QGIS, GeoPandas, Rasterio, Leaflet     |
| Rust             | 0 of 1             | The Rust book, Rust by Example, Microsoft Learn |
| Vaccines         | 7 of 7             | MedlinePlus, LibreTexts, University of Nebraska |
| Bicycle (French) | 2 of 3             | Sheldon Brown                                   |

A topic without a manual in the list still depends mostly on Wikimedia and its references.

## Manners

- The app says who it is, with the address of this repository.
- It follows robots.txt and asks each site for it once. The search addresses of Wikimedia are made for programs and are used directly.
- The search of Europe PMC is made for programs, and its robots.txt leaves it open.
- Some sites state in robots.txt what their pages may be used for (`Content-Signal`). Where it says `ai-input=no`, nothing is read. Many say only that nobody may train a model with them. We do not train, we quote a few words with a link, so those are read.
- A page whose authors refuse use with AI is not used, whatever its licence says.

## Looked at and left out

- OpenStax: the books say that they may not be put into AI systems without written permission. The owner could ask for it.
- Stack Exchange: its rules seem to restrict use with AI. We did not find the current text, so it stays out until somebody has read it.
- The searches of LibreTexts and DOAB refuse programs without a key. arXiv told us to slow down at the first question.
- PubMed Central mostly shows programs a page without the article. Europe PMC can search, but its full texts need a reader of their own.
- Mwmbl, an open web search: free, but most answers did not fit the question.

## Code in lessons

The one drawing of a lesson was the only place for code. In a lesson about programming, each part of the explanation now has its own snippet: code, a command, a query, a settings file, or the tree of a project with its folders and files. The drawing is free to show how the parts of a system are arranged. The format did not change: a snippet is a `visual` block of the type `code`.

Models invent functions that sound right. In the first lesson, three of four snippets used one that does not exist. Two things changed: pages keep the lines and indents of example code, and the model looks at all snippets a second time with the manuals next to them. After that, 11 of 12 snippets (Python and Rust) ran without an error when we tried them by hand, and 11 of 12 again in a later round. The one that failed used a function that QGIS does not have. The app itself never runs snippets, so a mistake can still be in one.
