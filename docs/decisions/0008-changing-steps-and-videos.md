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
- **It changes lessons, not the plan.** The steps and their goals stay. Once the lessons are being written, the plan cannot be made again, but steps can be added (see below).
- **Programming language.** A lesson on Leaflet was written in R, because one of its pages was about R. Lessons are now told which languages the other steps use, and that a page never decides it.

## Adding steps to a roadmap that is written

Added on 2026-12-28. The learner says what is missing. The model proposes one more stage with one to six steps, and sees the whole plan, so that it does not repeat it.

- **Nothing changes before the learner says yes.** The proposal waits beside the plan (`addition`), also after the app was closed. Single steps can be taken out of it.
- **New steps come last.** What is written keeps its place, its versions and the progress of the learner. New steps can need any step before them.
- **The rules of the roadmap count here too**, for the plan and for the lessons.

## Roadmaps from elsewhere (2026-12-28)

The owner could not find where to change some roadmaps: the four that come with the app had no tools for it, and neither had opened files. Now every roadmap in the app has them. The first change makes a project out of the roadmap (`projectOf`), with the same ids, so progress and translations stay. It takes the place of the original on the home screen. The original is not touched and comes back when the learner deletes the changes. The project says that it was opened, so the app does not offer to shorten or redraw lessons that somebody else designed. Before roadmaps are published (Phase 5), a changed one needs an id of its own and `basedOn`.
