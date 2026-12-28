# 0015. Links and course plans

Date: 2026-12-28. Status: accepted.

The owner put the address of a university curriculum into "Change all steps". The model saw only the address and would have guessed. The box also held 500 characters, too few to paste the page. And "Change all steps" keeps the steps, while a curriculum needs other ones.

## What the learner gives

- One box is used for every request. A link in it is read as soon as it is pasted or finished, by the same reader as all sources: only public addresses, and only where the site allows it.
- Nothing starts while a page is unread. The learner sees what was read, or why not, and can paste the text or go on without it.
- A paste that does not fit into the box becomes a text to work from, up to 40,000 characters. The box holds 2,000. Until 2026-12-28 every paste of 800 characters did, and a long request was then not read as one: its link was not opened and its wishes were lost. Up to three links in such a text are read too.
- Pages and texts stay in the project on this computer (`materials`). They are not part of the roadmap file. A page that teaches can be quoted as a source. A pasted text cannot, because it has no address.

## What the model makes of it

- One job reads each text first (`digest`). It says whether the text is a course plan, and lists its points. Each point needs the words of the text, and code checks that they are there.
- The goals and the description of the contents are asked for in two lists. With one list the model took only the goals, and a course about sensors lost noise and the physics of sensors.
- Stages and steps say which points they cover. Code sends the model back when a point is missing. What is still missing then is shown to the learner, not hidden.
- The writer of a lesson gets its points, with the words of the plan beside them. A translation alone was wrong once: "tvåpol" became "two-port".

## Planning a written roadmap again

- The new plan is a proposal beside the old one (`revision`). Until the learner chooses, no lesson is written.
- Lessons that are used again keep their id, and with it the progress. Those that have to teach a point are written again, and the old version stays an earlier one.
- The old plan and its lessons are kept and can be brought back.

## Tried

Gemma 4 12B with the real page of course 5EL267 in Umeå and the electronics roadmap: 16 points found, all with a step, in about three minutes. No point was invented. Reuse of old lessons was weak, which is why the learner can keep them by hand.
