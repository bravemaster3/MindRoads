# Status

Updated: 2026-12-28. **Phase 2 is under way: the app makes roadmaps with a local model. Phase 0 has one open check.**

## Done

- Phase 0: monorepo, lint rules with package boundaries, CI, English and French text, design tokens, desktop core in Rust (model process and job clock), network guard for Node, quote matching, first step writer, four MCP tools, timing of two local models.
- `format`: the whole roadmap, versions, canonical JSON and hashes, comparing, combining, `.mindroad` files, JSON Schema.
- `renderers`: every block type, and every visual type except `simulation`.
- App: home, roadmap and step screens with four example roadmaps (piano, orbits, bread, electronics). The map, its topics and the boxes in drawings open for details. Progress and opened files are remembered.
- Phase 2, first part: engine from a typed topic to a checked step ([record](decisions/0007-roadmap-engine.md)), search in manuals, open textbooks, review articles, Wikipedia, Wikiversity, Wikibooks and the works that articles refer to ([record](decisions/0010-varied-sources-and-snippets.md)), guarded page reading and a database in the core, create form, plan to look over (rename, take out), live map with signs of life, pause and go on. Steps and plans change by saying what should be different, with old and new side by side ([record](decisions/0008-changing-steps-and-videos.md)). Videos play inside a step. Lessons are a summary, short cards with pictures or code, and then a test on its own screen ([record](decisions/0011-short-lessons-then-a-test.md)). Things that have a place or a shape are drawn as sketches, which code checks and lays out, and each subject has its own kinds of pictures ([record](decisions/0012-pictures-that-fit-the-subject.md)). One wish can change all steps, also those that are not written yet, and a finished roadmap can get more steps. Any roadmap can be read in another language, and each snippet can be had in another programming language, made on the computer when asked ([record](decisions/0013-other-languages-beside-the-original.md)). Every lesson ends with the step before and the next one, chosen from what the learner finished and what each step needs (`next.ts`). Several roadmaps wait in a line, and unfinished ones go on when the app opens, unless the learner paused them. The app looks at the computer, suggests a model that fits, downloads it and measures it ([record](decisions/0009-choosing-a-model.md)).
- Setup guide for a new computer: [SETUP.md](SETUP.md), tried on a second Windows computer.
- Decision records: [Coolify](decisions/0001-deploy-hub-with-coolify.md), [Tauri and models](decisions/0002-tauri-and-local-models.md), [quotes](decisions/0003-quote-matching.md), [assistant](decisions/0004-assistant-connection.md), [format](decisions/0005-format-files-and-merge.md), [visual direction](decisions/0006-visual-direction.md).

## Left in Phase 0

- The visuals, sound and job on real macOS and Linux computers. CI only builds the app there.

## Next

The rest of Phase 2:

- Full evaluation: five models were compared on six topics ([record](decisions/0009-choosing-a-model.md)), and Gemma 4 12B made one step for all 18: every plan and step was usable, and 99 of 100 drawings in two runs. Six more hidden topics and the 150 labelled claims need the owner.
- Other sources: arXiv, Crossref, Wikidata, Open Library, and more manuals, above all in languages other than English. Papers from Europe PMC and manuals for history, baking, gardening, philosophy and more programming languages are in.
- Other ways to run a model: local servers, and own API keys in the keychain of the system.
- One readable document about risky topics. Today the rule is only in the first prompt.

## Not there yet, on purpose

- The web version cannot create roadmaps and does not offer it.
- In the plan, steps cannot be moved yet.
- The app does not search YouTube itself. That would need a key from Google for everybody, and nobody should have to arrange one. It opens the search in the browser.
- The list of models comes with the app. Updating it from the hub, signed, is Phase 4.
- What was done away from the screen, and answers in own words, the learner marks alone. The result of a test is shown and not kept yet. The full hint ladder, reviews and help styles are Phase 3.
- Progress and opened files live in the web view of the app. They move to the database in Phase 3. Roadmaps made in the app are in the database.
- Comparing and combining have no screens yet (Phase 6).

## Known problems

- If the app crashes on macOS or Linux, llama-server may keep running. On Windows it ends with the app.
- A minimised window keeps drawing and wastes battery. The core should tell the page when it is minimised (Phase 2).
- On the large map, a line that turns to the next row can cross a step name. Fix in Phase 3.
- The smallest model (Gemma 4 E2B) makes a lesson in about a minute and a half, in the language of the learner, but it is weak. In five lessons in French, Swedish, Spanish and German, none of 16 facts was fully supported by a source. Some lessons end with only one or two questions that code can mark.
- If the model program breaks off, the app starts it again and repeats that one job. If it breaks a second time, it says so.
- Facts with a supporting source: 24% to 58% in the comparison of models, 13 of 17 in five long lessons with the new sources, 9 of 10 in four short ones. Short lessons name fewer facts. The middle models are between: 14 of 22 in six lessons, two for each model. On all 18 topics Gemma 4 12B reached 26 of 35 (74%). A second search for the proof of each fact made that 29 of 35 in the same lessons, but 18 new lessons gave only 23 of 32 (72%). The goal of 80% is not reached. The first lesson was ready after 4 minutes at most, on a graphics card.
- Topics without a manual in the list still rest mostly on Wikipedia and its sister projects.
- Wikipedia allows 10 questions a minute to programs that do not say how to reach their maker, and 200 to others. The app waits when it is asked to. It now names the address of this repository.
- Snippets in lessons are looked at twice by the model, but never run. One of the 12 in the long lessons did not work. All 7 in the short ones did.
- Code checks where things lie in a sketch, but not sums that a model writes into a box or a table. One of the rewritten lessons on zonal statistics says that the mean of 10, 15, 20 and 25 is 15. It is 17.5.
- Some Python snippets have a line break inside a string in single quotes, where the model meant `\n`. Python refuses that.
- Translated lessons and converted snippets were tried with Gemma 4 12B only: Swedish and Arabic, and three snippets. One of the three, from Python to R, was wrong.
- The interface itself is in English and French only, also around a lesson in another language.
- Small models still write wrong sentences now and then. Facts without a source are marked, but not every sentence is a listed fact.
- pnpm keeps linked folders in its store. On Windows, CI does not cache them, because they come back unreadable.
- pnpm warns that `enableGlobalVirtualStore` gets a new name in pnpm 13.
- `domutils` is pinned in `pnpm-workspace.yaml` because of known vulnerabilities.
