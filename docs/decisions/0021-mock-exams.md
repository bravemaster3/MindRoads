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

Later on the same day, all 57 papers from 19 dates were read: 3,471 of 3,487 questions. The place of a line on the page now says which lines are options and where a long one goes on, so papers without numbers can be read too.

## Pictures

Added on 29 December 2026, after a learner sat a paper and saw no ECG. The app had guessed from the words which questions need a picture, and missed most of them.

- Code finds the pictures in the PDF, and the lines around a picture say which question it belongs to. Every picture beside a question in the 57 papers found its question. Copies at the end of a paper are left out.
- Only the picture is cut out, so a marked answer beside it is never shown.
- The file is fetched again from its link, one paper after the other, when the page of the exams is opened. The pictures are kept in the database as the kind `pictures`, and go when the paper or the roadmap goes.
- Curves that are drawn with lines are not found. Such a question says that a picture may be missing, when its words tell.

## Not done

- Exams without options, or without a marked answer, cannot be sat.
- No model explains why an answer is right. A wrong explanation of a right answer would be worse than none.
- The official answer can be old. The result says that too.
