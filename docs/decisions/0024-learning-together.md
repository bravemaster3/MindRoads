# 0024: Learning together on the hub

Date: 2026-12-29. State: accepted, asked for by the owner. Builds on [0023](0023-the-hub.md).

**Signing in** is with Google or GitHub. The link by mail is off (`EMAIL_SIGN_IN`), so signing in never uses up mails. It stays for tests, and for `pnpm hub`. From GitHub we ask for the list of addresses and keep the main one that GitHub has confirmed. The made up address that GitHub uses to hide the real one (`users.noreply.github.com`) is never kept, because nobody reads mail there. No confirmed address means no account.

**My own copy** has a new id and names the original in `basedOn`. **Suggest an improvement** stores a whole roadmap beside the version it began with. A file does not say with which version it began, so the hub takes the one that shares the most lessons with it. Accepting uses `combine` from `packages/format`: changes elsewhere stay, and where two people changed the same place the keeper chooses. The new version names the suggester as its author.

**Why people talk here.** Large studies found that reminders and plans alone rarely make more people finish a course. So the hub offers other people: questions under each lesson, a reply that solves it, a number of people who learn the same, and a mail when somebody answers. No points, no ranking, no streaks. How far somebody is never leaves the browser.

**Mails** are collected for two minutes, so that one person gets one mail. A limit for each day (90) stays under the free plan of Resend, and what does not fit goes out the next day. Direct messages are on, the weekly reminder and news only for those who say yes. Every mail has a link that stops all of them, also for the button of mail programs. The address of a keeper is never shown.

**The Share button in the app** hands the file to the hub, which keeps it for an hour under an address that cannot be guessed. The browser opens there, and the person signs in, looks and decides. (Changed by [0026](0026-account-in-the-app.md): the app can be connected to an account.) The app never holds a key to an account. This is simpler than the sign-in with PKCE in SPEC 9.8 and gives the app less power.

**Search across languages** uses `multilingual-e5-small` (MIT, 94 languages, 118 MB) with `pgvector`. It runs as WebAssembly in the same process: about 15 ms for a question, about 500 MB of memory. Tried with 7 roadmaps and 10 questions in other languages: all 10 found the right one first, and three questions about something else found nothing. Even strangers get 0.8 from this model, so only what is above 0.825 counts. `Qwen3-Embedding-0.6B` was not tried: it is five times larger, and this one was good enough. The number needs another look when there are hundreds of roadmaps.

**Old exams** that shaped a course are named among its sources, with title, site and address. The exam files themselves are not shared.

**Reports.** The people in `MODERATORS` see them on a page. Removing needs a reason, which the person gets, and can object to once. Who reported and gave an address hears the decision.
