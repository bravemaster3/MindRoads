# 0017. Files and old exams

Date: 2026-12-28. Status: accepted.

The owner asked for a course that prepares for the Swedish exam for doctors, and gave two addresses with the wish to find the old exams there. The app read the words of the pages and nothing else. One of them links to 57 PDF files with the exams and their official answers. The plan was built on points such as "repeat theoretical knowledge".

## Files

- The app reads PDF, Word (docx), PowerPoint (pptx) and plain text, up to 40 MB and 150,000 characters, from a link or from the computer of the learner.
- They are read in TypeScript (`packages/retrieval/documents.ts`) with pdf.js (Apache 2.0) and fflate (MIT). The Rust core only gets the bytes, behind the same guard as pages. The first bytes of a file say what it is, not its name.
- A page shows the files that it links to, each with the short line above it, such as a date. The first six are chosen, the learner decides, and twelve is the most. They are fetched one after the other, and only where the site allows it.
- Only files on the page itself are offered. The app does not search other pages of the site.
- A scan has no text, and the app says so.

## Old exams

- The model says whether a text is a plan, an exam or something else. Code then cuts an exam at its questions, and the model says for each one what it tests and to which area it belongs. Each job reads about ten questions, so closing the app loses little.
- Code counts. An area gets as many points as its share of the questions, and the points go into the plan like those of a course plan. So the lessons are where the exam is.
- With 12 papers (729 questions) the first course of the owner had one lesson for 50 questions on psychiatry. Three things were changed: a deep course gets up to 48 points instead of 30 when there are many questions, the model gives a lesson to each question instead of listing questions for each lesson, and a lesson that gets nearly everything is sent back and then cut. A point now names things from all of its questions, not the first five.
- What a model cannot place it puts into the last stage. A stage with more than 7 exam points is divided by code into stages named after the areas of the exam, and the last stage stays for practice.
- A lesson with the title of an earlier lesson is sent back once and then left out. A planning job that still fails begins again by itself with other seeds, three rounds in all, and "Try again" uses new seeds too: the same seed gives the same mistake.
- When a plan is made again, the questions are put together again, but no paper is read twice.
- The official answers in these PDF files are only drawn, as a green tick beside a line. Code finds small green shapes and marks the line. In four real papers it found one answer for each question: 140, 140, 28 and 15.
- A lesson gets up to four real questions of its points, with their answers. It must agree with them, and asks at least three questions of the same kind with new cases. The old questions themselves are not shown and never copied, because they belong to somebody else.
