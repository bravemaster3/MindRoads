# 0012 Pictures that fit the subject

Date: 2026-12-24. Status: accepted. The owner found sheet music in a lesson about spatial joins.

## What went wrong

The roadmap about geospatial development was planned by an early prompt (`scope/5`), which took the topic for music. The present prompt gets it right: 12 of 12 tries with Gemma 4 12B, 12 of 12 with E2B. But a subject was never looked at again, so lessons that were written later, with newer prompts, were still told "This is music". The captions described the right picture (a grid of pixels under a polygon). The model had to draw it as notes, a piano and a fretboard, because nothing else was on offer.

Three more things made lessons weaker than the model is. Every lesson had to have exactly three pictures, so the third was often the second again. There was no way to draw something that has a place or a shape. And an example could ignore the numbers of its own problem.

## What changed

- **Subject.** A subject from a prompt before `scope/9` is asked for once more before the next lesson is written.
- **Kinds of pictures for each subject.** The shape of the answer holds only what the subject has a use for (`pictures.ts`). Piano, fretboard and notes exist only in music.
- **Sketch.** A new kind for models: points, lines, areas and circles, given as positions. Code draws it and finds a free place for each name. The model also says what the picture must show, such as "Station A inside District 1". Code checks this with the numbers and sends the sketch back when it is not so.
- **Cells.** A sketch with a value in every cell, for rasters, images and matrices, and zones over it. It was a part of the sketch at first, and then the model left it empty and drew circles called "Pixel A".
- **The format did not change.** Both are stored as an `illustration`, which every version of the app can show.
- **First what, then how.** The writer says what there is to see before it chooses the kind. Two or three pictures, one to three in programming. Only one drawing with loose boxes (concept map or mind map) in a lesson, and all its boxes must be connected.
- **Weak spots go back once.** An example that uses none of the numbers of its problem or is in English, two questions with the same prompt, more than three questions of one kind, and a question that names a passage. Only once, because a second time would cost the learner the lesson. A question that names a passage is then left out.
- **Layout.** Words begin at the top of their card and stay in sight next to a tall picture.

## Old roadmaps

A roadmap with instruments in it that is not about music offers to write its lessons again. No lesson is written again without the learner, and the old versions stay.

## The title is compared with the topic

Added on 2026-12-25. A roadmap for the topic "Mastering all keys on the piano" was called "Programming Logic and Syntax", with a summary about writing software. Its outcomes and lessons were about the piano. An early prompt (`scope/4`) and Qwen 3.5 4B made it, and nothing compared the title with the topic.

- **A separate question.** The model names the subject of the topic and of the title, and says whether they are the same. If not, it writes a new title and summary from the topic and the outcomes. Qwen 3.5 4B judged 22 of 22 pairs right: 10 titles that belonged to their topic and 12 that did not.
- **Saved roadmaps too.** This happens once, before the next lesson is written. A title that was cut off at the old limit of 70 characters gets a new one as well. A roadmap that is finished keeps its title, unless a lesson is written again.
- **One instrument.** A roadmap about the piano is not offered a fretboard, and one about the guitar no keyboard. A lesson that has the wrong one is offered for writing again.
