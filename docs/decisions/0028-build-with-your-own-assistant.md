# 0028: Making a roadmap with the learner's own assistant

Date: 2026-12-30. State: accepted. Follows [0027](0027-check-with-your-own-assistant.md) and SPEC 7.6.

**Question.** A learner with a plan for Claude Code or Codex wants it to write a roadmap in place of the free model. How do our rules stay in force?

**Decision.**

- **Chosen for each roadmap.** The form asks who makes it. The free model stays the first choice. The model of this computer then leaves that roadmap alone, until the learner hands the rest over to it.
- **The learner accepts the plan.** The assistant sends a plan and has to stop. No tool can accept it. Code refuses circles, and two lessons with one title. A topic that would help to hurt people ends there.
- **The same code as for the free model.** Lessons go through `buildStep`, drawings through the same checks and layout, and sums in courses about health need a formula that was given. A lesson with a mistake is not saved, and the assistant hears why.
- **Our own page reader.** The app fetches every page itself. A quote that is not on the page is refused. After that the assistant reads each fact against the words around its quote and judges it, as the free model does.
- **What only seems weak** can be sent again with a word that says it was looked at. Those checks guess, and must not lock a good lesson out.
- **Finished lessons stay.** The assistant cannot write over one. A repair goes through a check, where the learner decides.
- **What it sees.** Roadmaps that the learner gave to it, with the texts and files added to them. The form says that these go to the company behind the assistant.
- **What readers are told.** The roadmap names the model, as it called itself.

**First real try.** Claude Code 2.1.358 on Windows, "How ocean tides work", for a beginner. The plan with 12 lessons took 85 seconds. The first two lessons took 2 minutes 20 seconds together. All 10 facts had a quote that code found on the page. The sums in both lessons are right. Claude Code gave the use as about 0.54 US dollars for the plan and 0.80 for the two lessons, at API prices.

**Different from SPEC 7.6.** The tools have other names, and `check_step` and `finish_roadmap` are not needed: every lesson is checked when it is saved, and can be learned at once. Searching the hub is not there yet.

**Not tested.** Codex, macOS and Linux, a whole roadmap in one go, and files from the learner with a real assistant.
