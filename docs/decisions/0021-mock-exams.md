# 0021. Mock exams from the real papers

29 December 2026. Accepted.

## Why

A learner who prepares for an exam needs to sit it: many real questions, a clock, no help, and a result. Old exams were already read for the plan of a roadmap, but their questions could not be answered in the app.

## What

- Every roadmap in the desktop app has a page for mock exams. It uses the papers that the roadmap was made from, and the learner can add more as files or links. Added papers do not change the plan.
- Code reads the questions, not a model. A question counts only with its options and an official answer in the text: a mark beside it, a line such as "Answer: C", or a list of answers at the end. The words are those of the paper.
- Marking is code. No model judges an answer, and no model explains why it is right.
- A learner sits a whole paper or a mix. In the mix, questions that were missed or never seen come first, one from each case.
- In a case with several parts, an answer closes when a later part was opened, because that part often tells it.
- The result shows the subjects, the weakest first, and links a missed question to the lesson that was planned for it.
- Papers and results are kept in the database of the learner as the kinds `paper` and `sittings`. The format of roadmaps did not change, and nothing of this is in a shared file. Deleting the roadmap deletes them.

## What we saw

In 12 papers from four dates of the Swedish test for doctors from abroad, 729 of 729 questions were read, each with one official answer.

## Not done

- Exams without options, or without a marked answer, cannot be sat.
- Pictures are not kept. Such a question says so and links to the paper. The mix leaves it out.
- The official answer can be old. The result says that too.
