# 0013 Other languages beside the original

Date: 2026-12-28. Status: accepted. The owner asked for both parts.

## Any roadmap in any language

The learner chooses a language on the map or in a lesson. The local model translates the names on the map first, then the open lesson, then the next one. A lesson is shown whole in the other language, or in the original until then. Going back is one press, and what was translated stays on the computer.

- **A layer, not a copy** (SPEC 8). The format did not change, and saving a file saves the original. The layer holds each text of the original with its translation. SPEC 8 names block ids and the hash of the step. The text itself does the same with less: a changed text is no longer found, and only that one is translated again.
- **Code guards what must not change.** Code, formulas, marks of facts and addresses are replaced by placeholders. After that, code compares placeholders, numbers, lines, gaps and length. Good texts of an answer are kept, and only the others are asked for again. After three attempts a text stays in the original, and the page says how many did.
- **Key words** of a lesson are shown in both languages, for somebody who follows a course in one language and thinks in another. This stands in for the original term in brackets.
- **Quotes stay in the language of the source.** A translated quote could no longer be compared with its page.
- **It goes before lessons that are being written**, but does not interrupt the job of the moment.
- Languages are not tested and rated one by one yet (SPEC 8). The page says that a computer translated it.

## A snippet in another programming language

Each snippet says which language it is in. Where a model is installed, the learner can choose one of 17 languages. The model writes the snippet as people write it there, looks at it a second time, and says what is different. It is never run, and the page says so. Settings, pages and plain text have only their name.
