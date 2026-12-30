# 0014. The line, and what a learner did

Date: 2026-12-28. Status: accepted.

## The line

The app does one job at a time. With several roadmaps, translations and changes, the owner no longer knew what was waiting for what.

- `upcoming` (engine, `line.ts`) plays the real rule for the next job forward. So the list cannot say something else than what will happen. One lesson is one entry, although it takes several jobs.
- Snippets and translations of the open page go before lessons, as before, and are listed there.
- A second list has what stands still until the learner says something: a plan, new steps, a new version, a pause.
- Sentences about translations and snippets name the model that made them. "Your computer" said too little about who did the work.

## What a learner did

- `packages/learning` has the rules and imports only `format`. Only the app may import it, so nothing that publishes can see it (hard rule 5).
- One document for each roadmap in the database of the app: finished steps, first answers, and the memory state of each question. A browser keeps the same in its own store.
- Progress from before is copied the first time. The old record is not removed.

## Reviews

- `ts-fsrs` 6 with the FSRS-7 model and its standard weights, no short steps, at most one year. MIT licence, no network.
- Marks come from the first try: wrong, or the answer was open: "again". Right with hints: "hard". Right alone: "good". "Easy" is not used, because one good answer would send a question away for 54 days.
- We keep two promises that FSRS does not make: nothing comes back on the same day, and a missed question comes back the next day.
- A day has as many questions as fit into the chosen time, at 40 seconds each. The rest waits, and the app says so without blame.
- Only questions that code can mark come back. Steps that a learner marked as known do not.

## Help

`helpFor` decides which hints and when the answer can be opened. The question screen only asks it. In Coach the answer needs a try and all hints, and a test presses the buttons in random order to prove it. In a check without help there are no hints, and the answer opens after the first try.
