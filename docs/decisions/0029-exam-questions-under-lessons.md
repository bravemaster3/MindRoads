# 0029: Exam questions at the end of lessons

Date: 2026-12-31. State: accepted. Follows [0021](0021-mock-exams.md) and [0027](0027-check-with-your-own-assistant.md).

**Question.** A learner has thousands of questions from old exams. How do the right ones come to the end of each lesson?

**Decision.**

- **The free model of this computer sorts them, or the learner's own assistant.** The owner wants nothing that only works with a paid plan, so the free model is the first choice. It names one lesson for a question, or none. It works in batches of 8, after every lesson that waits, and goes on when the app is opened again. Both write to the same place, so one can go on where the other stopped.
- **An assistant** names at most two lessons. Three tools do it: `get_sorting_guide`, `read_questions` and `save_homes`. They answer only after the learner asked for it, on the page of the mock exams.
- **Neither touches a question or its official answer.** Those stay word for word as in the paper. If an answer seems wrong or old, an assistant can add a doubt. The free model is not asked for one, because it would be wrong too often. The app shows it beside the official answer, and lists all doubts for an expert.
- **Saved batch by batch,** with 40 questions in each for an assistant. The learner can stop and go on another day. The same question in two papers is sorted once, and a long case is sent with its beginning and its end only.
- **Beside the roadmap.** What was sorted is kept as the kind `sorting`. The format did not change, and nothing of it is shared, because the papers belong to others.
- **What it sees.** The questions, their answers and the list of lessons. The app says that they go to the company behind the assistant. It never sees what the learner answered, so papers and answers are in two files, `papers.ts` and `exams.ts`.
- **Practice, not an exam.** One question at a time, with the answer right after it. Those that were missed or never seen come first. The answers count when a mix is made, but are not in the list of results.

**Size.** The 57 papers of the first learner have 3,471 questions that can be used, and 3,458 different ones. That is about 87 batches.

**First try of the free model.** On 2026-12-31 Gemma 4 12B sorted 64 questions, taken evenly from all papers, in 86 seconds on an RTX A4000. All of them would take about 75 minutes there. Read by Claude and not by a doctor, about 5 of the 52 that got a lesson were in a poor place, such as myeloma under diseases of the nerves, and a few of the 12 without a lesson had one that fits. Smaller models were not tried.

**A real assistant.** Claude Code sorted 640 real questions on the same day. How good its choice is was not looked at.
