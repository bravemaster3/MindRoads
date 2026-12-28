# 0008 Changing steps, and videos

Date: 2026-12-24. Status: accepted. The owner asked for both.

## A wish becomes a new version

The learner says what should be different, for one step or for the whole plan. The app writes a new version beside the old one. The learner compares them and chooses. Nothing is replaced before that. Up to ten earlier versions of a step stay, and any of them can come back.

A new version goes through the same checks as a new step. Links that the learner added stay.

A job works on a copy of the project. What the learner changes meanwhile is joined with the result of the job, and the learner wins where both changed the same thing.

## Videos

- A video is a `resource` block with a YouTube address. The format did not change.
- Nothing is loaded from YouTube until the learner presses play. This is the one exception to "renderers never use the network". The app allows frames from `www.youtube-nocookie.com` and from nowhere else.
- The way to the browser is always there, because the player can refuse, and some videos may not be shown elsewhere.
- A pasted link is checked with the public oEmbed address of YouTube, which also gives the title and the channel.
- The app does not search YouTube by itself. Its terms do not allow programs to read the search pages, and the official search needs a key from Google. The app opens a search in the browser instead. The owner decided on 2026-12-24 that nobody should have to arrange a key, so it stays that way.

## Links

Every link to the outside opens in the browser of the learner, through one command of the core that accepts public http and https addresses only.

## One wish for all steps

Added on 2026-12-25. The learner can say once what should be different in every step: on the plan, on the map, and in a lesson.

- **It is kept with the roadmap** (`rules`, at most 6), so lessons that are written later follow it too. It is never part of a shared file. Taking it out changes nothing that is written.
- **New versions take the place of the old ones by themselves.** Choosing twelve times would be a burden. Each old version stays, and the rest can be stopped at any time. A step that the learner was changing already gets both wishes, and there they still choose.
- **It changes lessons, not the plan.** The steps and their goals stay. Once the lessons are being written, the plan cannot be made again.
- **Programming language.** A lesson on Leaflet was written in R, because one of its pages was about R. Lessons are now told which languages the other steps use, and that a page never decides it.
