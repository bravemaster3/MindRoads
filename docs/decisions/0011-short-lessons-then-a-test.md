# 0011 Short lessons first, then a test

Date: 2026-12-24. Status: accepted. The owner asked for it, because long texts are tiring and questions in the middle of a lesson get in the way of learning.

## What changed

- A lesson has two halves on two screens. First the summary, a picture of the whole and 3 to 6 cards. Then the test, one question at a time.
- A card has one idea in about 50 words. Code sends a lesson back to the writer when a card has more than 75.
- Lessons about programming have a snippet on every card that needs one, and one picture of how things are arranged. Other lessons have three pictures: one of the whole step and two next to their cards.
- The test has choice (one or several right), true or false, pairs, order, a gap, a number and something to do. All of them are marked by code, except what was done away from the screen and answers in own words. Those the learner marks.
- The first try counts for the result. Missed questions can be tried again, and nothing is locked.
- This replaces "attempt before answer" at the start of a step (SPEC 6). Old roadmaps still open: their questions move behind the lesson.
- The format did not change. The summary is a text block with only a list.

## Making old lessons short

A roadmap with long lessons offers to write them again. The new version takes their place, and the old one stays an earlier version.

## Checks

- A second look solves every question that code can mark. If it finds another answer, the question is taken out.
- The model used to number its own answers. It sometimes began with 2, and then good questions were thrown away. Now the shape of the answer has one field for each question, fact and snippet, so nothing can move.
- A snippet with only comments is left out.

## Several roadmaps

One model fits in the memory, so there is one worker. Between two jobs it chooses again: a begun lesson first, then what the learner waits for (a plan, a change), then the roadmap that the learner put first, then the others in the order they were made. What was not finished goes on when the app opens. A roadmap that the learner paused waits for them.

## What it gave

One lesson each on four topics (geospatial, vaccines, Rust, bicycle repair in French) with Gemma 4 12B: 17 to 39 words per card, one picture and three or four snippets in programming, three pictures elsewhere, and 4 to 7 checked questions of at least four kinds. 9 of 10 facts have a supporting source, and all 7 snippets ran. A lesson took about 2 minutes on a graphics card with free memory. Four lessons are too few for a verdict.

## Small models

- They could not say what kind of subject a topic is. The smallest was right for 3 of 10 topics, and one model taught baking with Python code. Labels that say what the learner does ("making or doing by hand" instead of "craft") solved it: 15 to 17 of 17 topics with all five models. `pnpm eval:subjects` measures it.
- They misspell what they want to look up, and then nothing fits. With fewer than four pages, the app looks up the topic itself, as the learner wrote it.
- Some lessons named no fact at all, so nothing in them was marked as without a source. Such a lesson goes back once.
- They read English sources and then wrote in English, also for a French topic. The language now stands at the end of every question, and code counts the most common English words in plans and lessons. Too many, and the text goes back.
- Gemma 4 E2B thought unseen, although we ask every model not to. A budget of zero for thinking stops it. One look at the questions took 4 seconds instead of 18.

## Proof and formulas

The first run over all 18 topics (Gemma 4 12B, one step each) showed three ways to lose a good source. A quote of more than 25 words was thrown away. The judge read only the first 1200 characters of a paragraph, even when the quote stood further on. And the writer, who sees five passages and has a lesson to think of, often gave no quote at all.

- A long quote is now cut to the 25 words that say most of the fact. The judge reads the part of the page around the quote.
- Every fact without full support gets one more search. Code picks passages for that fact out of all pages, the model points at a sentence, and the same two checks follow: code must find the words, and the judge must agree. In the same 18 lessons this lifted supported facts from 26 to 29 of 35. In 18 new lessons it was 23 of 32 (72%), so the goal of 80% is not reached.
- The drawing kind "formula" was used for sentences, SQL and arrows between words, and one such answer ran on for almost three minutes. Code now refuses these, a formula has at most 200 characters, and after three refusals the step gets a concept map instead.
- What is left is mostly not said by any page that was read, above all in Swahili, Arabic, and Spanish about business. Tried and dropped: letting the model name an article for each unproven fact and reading that too. It proved none of 9 facts, cost 14 to 36 seconds a lesson, and found half a proof about the Roman republic for a fact about a small business. Better pages before the lesson is written are the way to go.
