# 0020. The desktop core keeps the order of the fields

Date: 2026-12-29. Status: accepted.

The schema of an answer becomes a grammar, and the model writes the fields in the order of that schema. Our schemas use this: the explanation comes before the marked answer, and the reasoning before the verdict.

The core read each request with `serde_json`, which sorts the fields by name unless told otherwise. So in the desktop app the model answered first and reasoned after. Of the kinds of question, only "match" and "order" begin with the explanation in that order, and hardly any other kind was written. Tries without the app did not go through the core and never showed it.

- `serde_json` has the feature `preserve_order`, and a test in the core holds it in place.
- Lessons written in the app before this date were made with sorted fields.

**Found** in a course of 72 lessons: 57 questions, none with options to choose from, and 56 lessons without a question that code can mark. The same lessons, written without the core, had five or six such questions of four kinds.
