# 0016. Checked examples, and the words around a lesson

Date: 2026-12-28. Status: accepted.

The owner asked for two things: worked examples that are right, and translations that are complete, with titles. A lesson about Thevenin had given 12 V where 4 V is right. And an English lesson, read in Swedish, still had French headings.

## Worked examples

A learner copies a worked example, so a wrong one teaches a mistake. Asking the model "is this right?" does not help much, because it reads the wrong answer first. So (`example.ts`):

- The problem is solved again by somebody who sees only the problem. This happens until two solutions agree, three times at most.
- Each solution takes another way: the rule of the lesson, then the basic laws for each part. The same way twice gives the same mistake twice.
- The model writes sums, and code works them out. Code also reads the sums in the text of the example (`sums.ts`) and refuses a wrong result. What it cannot read it leaves alone.
- A solution says first what is not clear. One with a doubt does not count, and after two of them the problem is not good enough, even when they agree. In one trial two agreed that 9 V lie over a resistor without a current, and both had noted that the circuit was not described.
- Then the example stays, or its steps are mended, or another example is written, which is solved in the same way. If that fails too, the lesson has no example.
- Lessons that are there already are checked only when the learner asks, under "Change all steps". It takes the graphics card for a while. The old version stays an earlier one.

Two agreeing solutions are no proof. They come from one model.

## The words around a lesson

- Headings, hints, the test, the panel on the map and the end of a lesson speak the language that the lesson is read in. The page around it, with the tools to change it, speaks the language of the app.
- English and French come from the catalogues. For every other language the model translates these words once, and they serve all roadmaps. They are kept like a translation of a roadmap, under the name `words`. The plural forms of the language are asked for one by one.
- A title that comes back unchanged is asked for a second time. Before, it was kept without a word.

## One language in the original

The check for English in a plan counted words over all its texts. Five English goals in a French plan did not weigh enough. Now each title and goal is looked at alone, and two are enough to send the plan back.

## Tried

Gemma 4 12B, with the 11 examples of the electronics roadmap and two wrong ones about Thevenin. Half a minute for an example that is right, up to a minute and a half for one that is replaced. Of the wrong ones, none was kept in the last version. The solver needs the text of the lesson: without it, it divided by 4095 where the lesson says 4096.

The words around a lesson were made in Swedish: 127 texts, none left out. Short words need an explanation. Without one, "Take care" became a wish for good health.
