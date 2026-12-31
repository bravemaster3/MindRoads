# 0030: Old exams on the site, and feedback as a comment

Date: 2026-12-31. Status: accepted by the owner, who asked for both.

## Exams

- Old exams travel in a file kind of their own (`mindroad-exams`, `packages/format/src/exams.ts`). The roadmap format is unchanged, so versions, hashes and copies are too.
- The app sends them after the roadmap, once nothing changed for ten seconds. Answers of the learner are not in the file.
- They are private with the kept copy. When sharing, a box that is not ticked offers to share them too. What is shared is a copy: later changes stay private until shared again, and it can be taken away.
- Reason: whether old exams may be published again is unclear, and we found no authority that settles it. The person who shares decides, and each question names its exam and links to it.
- On the site, answers stay in the browser. There are whole exams and the questions under each lesson, and no mix of several exams yet.
- Tried with the medical course: 57 exams, 3,471 questions, 244 pictures, 14.3 MB. The limit is 30 MB.

## Comments

- A reader who is signed in writes in plain words what a lesson lacks. Only the reader and the keeper see it.
- The app of the keeper fetches the comments. The keeper edits the text first, then the model on this computer or an own assistant changes the lesson. Nothing changes without the keeper, because a comment is text from a stranger.
- "It is done" or "leave it as it is" sends the reader a message.
- The key of the app (0026) can therefore also send exams, and read and close comments. It still cannot make anything public.
- A comment can also be about the whole roadmap. The keeper then says what the model does with it: change lessons that the keeper chooses, propose new ones, or change every lesson. Only the keeper can know which of these a comment means, so no model guesses it.

## When the site is away

The site can be away, or older than the app, for a while. The app then tries again after two minutes, and waits longer each time, up to an hour. What the site read and refused is not sent again.
