# Status

Updated: 2026-12-31. **Phase 3 has begun: reviews, help styles and checks without help. Phase 2 still has open points, and Phase 0 one open check.**

## Done

- Phase 0: monorepo, lint rules with package boundaries, CI, English and French text, design tokens, desktop core in Rust (model process and job clock), network guard for Node, quote matching, first step writer, four MCP tools, timing of two local models.
- `format`: the whole roadmap, versions, canonical JSON and hashes, comparing, combining, `.mindroad` files, JSON Schema.
- `renderers`: every block type, and every visual type except `simulation`.
- App: home, roadmap and step screens with four example roadmaps (piano, orbits, bread, electronics). The map, its topics and the boxes in drawings open for details. Progress and opened files are remembered.
- Phase 2, first part: engine from a typed topic to a checked step ([record](decisions/0007-roadmap-engine.md)), search in manuals, open textbooks, review articles, Wikipedia, Wikiversity, Wikibooks and the works that articles refer to ([record](decisions/0010-varied-sources-and-snippets.md)), guarded page reading and a database in the core, create form, plan to look over (rename, take out), live map with signs of life, pause and go on. Steps and plans change by saying what should be different, with old and new side by side ([record](decisions/0008-changing-steps-and-videos.md)). Videos play inside a step. Lessons are a summary, short cards with pictures or code, and then a test on its own screen ([record](decisions/0011-short-lessons-then-a-test.md)). Things that have a place or a shape are drawn as sketches, which code checks and lays out, and each subject has its own kinds of pictures ([record](decisions/0012-pictures-that-fit-the-subject.md)). One wish can change all steps, also those that are not written yet, and a finished roadmap can get more steps. Roadmaps that came with the app or from a file can be changed too, and their original comes back when asked. Any roadmap can be read in another language, and each snippet can be had in another programming language, made on the computer when asked ([record](decisions/0013-other-languages-beside-the-original.md)). Every lesson ends with the step before and the next one, chosen from what the learner finished and what each step needs (`next.ts`). Several roadmaps wait in a line, and unfinished ones go on when the app opens, unless the learner paused them. The app looks at the computer, suggests a model that fits, downloads it and measures it ([record](decisions/0009-choosing-a-model.md)).
- A list of everything that is being made, in its real order, with what waits for the learner. It opens from the top of every page ([record](decisions/0014-the-line-and-the-learner.md)).
- Phase 3, first part ([record](decisions/0014-the-line-and-the-learner.md)): what a learner did is kept in the database of the app, apart from roadmaps. Questions from finished lessons come back on a schedule (FSRS), within the time that the learner chose. Hints open in order, in three help styles. Learners can say how sure they are, and see later how often that was right. Each finished stage has a check without help.
- Setup guide for a new computer: [SETUP.md](SETUP.md), tried on a second Windows computer.
- Phase 5, second part ([record](decisions/0024-learning-together.md)): signing in with Google or GitHub, own copies, suggested improvements with what changed, accept, choose and decline, questions and replies under each lesson, learning along with others, messages on the site and by mail, a page for moderators with reasons and objections, search across languages, and a Share button in the app. Old exams are named among the sources.
- Phase 5, first part ([record](decisions/0023-the-hub.md)): the hub in `apps/hub`. Share a roadmap from its file after seeing what becomes public, versions with a note, take down, search, reading with maps, drawings and tests without an account, reports, rules, privacy, download and deletion of an account. English and French. Docker image, Compose file for Coolify, encrypted nightly backup and restore ([guide](guides/deploy-coolify.md)).
- Decision records: [Coolify](decisions/0001-deploy-hub-with-coolify.md), [Tauri and models](decisions/0002-tauri-and-local-models.md), [quotes](decisions/0003-quote-matching.md), [assistant](decisions/0004-assistant-connection.md), [format](decisions/0005-format-files-and-merge.md), [visual direction](decisions/0006-visual-direction.md).
- Old exams and the questions under each lesson are on the site too, private until their person shares them. Readers can give feedback as a comment, which the keeper edits and lets a model carry out ([record](decisions/0030-exams-and-comments-online.md)).
- The app finds and downloads new versions, checks our signature, and uses them after a press ([record](decisions/0031-updates-of-the-app.md), [how to release](guides/release-the-app.md)).

## Left in Phase 0

- The visuals, sound and job on real macOS and Linux computers. CI only builds the app there.

- Worked examples are solved a second time before anybody sees them, and lessons from before can be checked on request ([record](decisions/0016-checked-examples-and-the-words-around-a-lesson.md)).
- Requests can hold links and long texts ([record](decisions/0015-links-and-course-plans.md)). The app reads a link as soon as it is typed or pasted, shows what it read, and does not start before every page was read or left out. The model takes the points out of a curriculum, with the words of the page as proof.
- Files can be uploaded, and the files behind a link are offered: PDF, Word, PowerPoint and plain text. Old exams are read question by question, with their official answers, and what they ask most gets the most lessons ([record](decisions/0017-files-and-old-exams.md)).
- What the learner says at the start about the lessons themselves ("give the French word in brackets") is found by the model, copied word for word, and shown with the plan as wishes for every lesson. They can be changed or taken out before anything is written.
- Click or tap a word in a lesson and a box shows it in a language the learner knows: from words that the model prepared for the lesson, from Wiktionary and Wikipedia, or from the model for that sentence. Select an expression or whole sentences, and those are translated. On a phone the box is a sheet at the bottom. One language for all roadmaps ([record](decisions/0018-click-a-word.md)). It replaced the terms in brackets. Not tried on a real phone. With Gemma 4 12B, sentences took 1 to 3 seconds and were right in the 6 that were tried.
- Explaining an idea in own words, in any language: the model says which points are there, which are missing and what is wrong, with the words of the learner as proof ([record](decisions/0019-explaining-back.md)).
- What can be done with a whole roadmap (change all steps, add steps, plan it again) stands in one row, and one opens below it at a time.
- Mock exams: old exams with their official answers can be sat in the app, whole or as a mix, with a clock. The result names the weakest subjects and the lesson for each missed question. The learner can add papers to any roadmap ([record](decisions/0021-mock-exams.md)).
- The free model, or the learner's own assistant, can put the questions of old exams under the lessons that teach them. They stand at the end of a lesson, with the official answer after each one ([record](decisions/0029-exam-questions-under-lessons.md)). Tried with Gemma 4 12B on 64 real questions, and with Claude Code.
- Lessons have numbers on the map, in the lesson and in the buttons to the next one. The number is the place in the plan, so it can change when the plan does.
- The pictures of an exam (such as an ECG) are cut out of its PDF and stand beside their question. A long list of links can be pasted, and exams can be sat before any lesson is written.
- A list of corrections, one line for each lesson, sends those lessons back to be written again. They keep to it in every later version ([record](decisions/0022-corrections.md)).
- In courses about health, code leaves out calculations whose formula nobody gave, and a word that a correction calls wrong never reaches the model ([record](decisions/0025-sums-about-health.md)).
- Help texts stand behind an "i" that opens on hover, tap or keyboard. Files are added with the paperclip in the text box. Pages and lessons take less room.
- The learner's own Claude Code or Codex can check finished lessons and propose small repairs, which the learner takes or leaves one by one ([record](decisions/0027-check-with-your-own-assistant.md)). It can also plan and write a whole roadmap, which the learner accepts as a plan first ([record](decisions/0028-build-with-your-own-assistant.md)). One button connects it, and one opens Claude Code with the request written, which the learner sends. Tried with Claude Code on Windows, not with Codex, and not yet with a whole long roadmap.
- A roadmap can be renamed.
- A finished roadmap can be planned again, for example after a curriculum. The learner sees the new plan first, with the points that no step teaches, and can keep lessons that it leaves out.

## Next

The rest of Phase 5:

- Signing in with Google and GitHub, and sending through Resend, were not tried with real accounts. The rest of these parts has tests.
- The hub has its own look: a drawn map, covers with stations, pages of text with stops, light or dark by choice. The parts are in `apps/hub/src/web/layout.tsx` and `hub.css`. Pages of text were not read by a lawyer.
- On the hub a reader can choose a language and click a word of a lesson, which is looked up in Wiktionary and Wikipedia ([record](decisions/0018-click-a-word.md)). Sentences and whole lessons are not translated there.
- On a server, search across languages is off unless `SEARCH_ACROSS_LANGUAGES` is set, because it takes 500 MB of memory.
- The app can be connected to an account, and keeps the roadmaps of its person online, private until they choose otherwise ([record](decisions/0026-account-in-the-app.md)). The key store was tried on Windows only. The app and the hub were each tested with the other side played, not yet together on the public address. Progress does not follow between devices.
- Categories and filters, and roadmaps from the hub inside the app.
- The hub runs on a server through Coolify. Real mail and a second place for backups were not tried yet.

Then Phase 6, improving together: my own copy, suggest an improvement, accept or decline, helpers. Comparing and combining exist in `format`.

The rest of Phase 3:

- The tutor, with the first and the fourth step of the hint ladder (a question back, and a similar worked example). It needs the tests that it cannot be talked into the answer.
- Projects at the end of stages in roadmaps that the app makes, and less help in later steps.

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
- What was done away from the screen, and answers in own words, the learner marks alone. Such questions do not come back in the review.
- Opened files live in the web view of the app. Progress and roadmaps made in the app are in the database. What the web view kept about progress before is copied once and left there.
- A question comes back with its parts in other places. The same idea with other numbers or words needs the model, and is not built.
- Comparing and combining have no screens yet (Phase 6).
- A mix of several exams on the site, and opening the shared exams of somebody else in the app.
- No version was released yet, and the installers have no certificate from Microsoft or Apple. Updates were tried on Windows only.

## Known problems

- If the app crashes on macOS or Linux, llama-server may keep running. On Windows it ends with the app.
- A minimised window keeps drawing and wastes battery. The core should tell the page when it is minimised (Phase 2).
- On the large map, a line that turns to the next row can cross a step name. Fix in Phase 3.
- The smallest model (Gemma 4 E2B) makes a lesson in about a minute and a half, in the language of the learner, but it is weak. In five lessons in French, Swedish, Spanish and German, none of 16 facts was fully supported by a source. Some lessons end with only one or two questions that code can mark.
- If the model program breaks off, the app starts it again and repeats that one job. If it breaks a second time, it says so.
- Facts with a supporting source: 24% to 58% in the comparison of models, 13 of 17 in five long lessons with the new sources, 9 of 10 in four short ones. Short lessons name fewer facts. The middle models are between: 14 of 22 in six lessons, two for each model. On all 18 topics Gemma 4 12B reached 26 of 35 (74%). A second search for the proof of each fact made that 29 of 35 in the same lessons, but 18 new lessons gave only 23 of 32 (72%). The goal of 80% is not reached. The first lesson was ready after 4 minutes at most, on a graphics card.
- Lessons made in the app before 29 December 2026 were written with the fields in the wrong order. They have few questions, nearly all "match" and "order", and weaker checks ([record](decisions/0020-the-order-of-the-fields.md)). Writing them again helps.
- Topics without a manual in the list still rest mostly on Wikipedia and its sister projects.
- Wikipedia allows 10 questions a minute to programs that do not say how to reach their maker, and 200 to others. The app waits when it is asked to. It now names the address of this repository.
- Snippets in lessons are looked at twice by the model, but never run. One of the 12 in the long lessons did not work. All 7 in the short ones did.
- Code checks where things lie in a sketch, but not sums that a model writes into a box or a table. One of the rewritten lessons on zonal statistics says that the mean of 10, 15, 20 and 25 is 15. It is 17.5.
- Translated lessons and converted snippets were tried with Gemma 4 12B only: Swedish and Arabic, and three snippets. One of the three, from Python to R, was wrong.
- The interface itself is in English and French only. The words around a lesson, such as headings, hints and the test, follow the language of the lesson ([record](decisions/0016-checked-examples-and-the-words-around-a-lesson.md)). In the review, where questions come from several courses, they follow the app.
- Plans in another language that were made before 2026-12-28 can have goals in English. New plans are sent back when two or more are.
- A model can still fail to plan. Then the app asks up to nine times by itself, with other seeds, and keeps the stages that are done. A roadmap cannot change its model, and its title cannot be changed yet.
- The advice on which model to choose rests on the comparison of models and on trials. Only Gemma 4 12B was tried with old exams.
- Small models still write wrong sentences now and then. Facts without a source are marked, but not every sentence is a listed fact.
- In a graph, the last number under the axis can be cut off ("1,000" in the lesson about flour).
- Deleting a roadmap leaves what the learner did with it in the database.
  - Worked examples are solved a second time, by the same model. In a trial with Gemma 4 12B on the 11 electronics lessons, the wrong results that were known (resistance of a thermistor, voltage of a converter, a circuit that was not closed) were mended or replaced, and right ones stayed. Two solutions can still share a mistake, and nobody checks whether an example is wise: a new one put 10 ohm across 9 V, which gets hot. A check takes half a minute to a minute and a half for each lesson on a graphics card, and was not tried with smaller models.
- Pages that need a login and scans without text cannot be read. Of a link that page is read and the files that it links to, not the other pages of the site ([record](decisions/0017-files-and-old-exams.md)).
- An exam whose questions have no numbers can be read when its page shows which lines are options. Otherwise it is read in pieces of equal length, which can cut a question in two.
- A right answer in an exam is only known when the text says it or when a green mark stands beside it. With other marks the lesson has only the questions.
- Mock exams need options and a right answer: marked, in the text, or in a second file added with the paper. Nothing explains why an answer is right. Pictures come from PDF files only, and curves that are drawn with lines instead of stored as a picture are not found. A file that was uploaded for the plan has no pictures until it is added on the page of the exams.
- Corrections are checked by the same model that wrote the lesson. What it still finds wrong is shown, and what it misses is not.
- In courses about health, an invented number without a calculation is not found, and right calculations are left out when their formula was not given.
- When a roadmap is planned again, the model leaves out lessons that would still fit. The learner can keep them with one press.
- When a written roadmap is planned again, wishes about the lessons in that request only shape the plan. For the lessons there is "Change all steps".
- A link in a wish that was made before links could be read is still only an address. It has to be given again.
- pnpm keeps linked folders in its store. On Windows, CI does not cache them, because they come back unreadable.
- pnpm warns that `enableGlobalVirtualStore` gets a new name in pnpm 13.
- `domutils` is pinned in `pnpm-workspace.yaml` because of known vulnerabilities.
