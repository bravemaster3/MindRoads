# 0027: Checking lessons with the learner's own assistant

Date: 2026-12-30. State: accepted. Follows [0004](0004-assistant-connection.md) and SPEC 7.6.

**Question.** The free model writes the lessons, and some mistakes stay. How can a stronger assistant that the learner already pays for find and repair them, without a login in our app and without lessons that change by themselves?

**Decision.**

- **Direction.** The learner's Claude Code or Codex connects to Mindroads. The app never starts a conversation with one and never sees a login.
- **The way in.** The assistant starts the program of the app itself with the word `assistant`. That copy opens no window. It hands each line to the running app over a socket on this computer, with a random secret from a file in the app's own folder. When the app is closed, or the connection is off, the assistant gets a sentence that says so. It is off until the learner turns it on.
- **One button to connect.** When the learner presses it, the app runs the command `mcp add` of Claude Code or Codex, with fixed words, so nothing has to be copied. This only writes a setting. The app starts no conversation, so SPEC 7.6 holds. The lines to copy stay for who wants them.
- **One button to open it.** The button opens Claude Code's own link, `claude-cli://open`, with the request written in the box. Its documentation says that nothing is sent until the person presses Enter. So the learner starts every conversation, in a window they see, and SPEC 7.6 holds. The app does not run `claude -p` in the background with a subscription: read on 2026-12-30, Anthropic's legal page forbids third party developers to route requests through plan credentials on behalf of their users, and no page says that this case is allowed. Codex keeps the sentence to copy.
- **Rust carries, TypeScript decides.** The core passes lines on. The tools are in `packages/mcp-tools/src/checking.ts`, and each message is answered alone, without a session.
- **Small repairs, not new lessons.** A proposal replaces one block of a lesson by a block with the same id and type. Code checks it against the format, and it cannot bring in new claims. A whole new lesson from a model can bring new mistakes into parts that were right.
- **The learner decides.** Each proposal shows what goes and what comes, with a reason. Taking proposals makes one new version of the lesson, and the old one stays. A proposal for a lesson that has changed since is not offered any more.
- **What it can see.** Only finished lessons that the learner asked to have checked, their sources and their corrections. It cannot see files that the learner added, progress or answers. No tool can publish, delete or run anything.
- **What readers are told.** The lesson says which assistant read it, by the name it gave itself, and that no expert has. This goes away when the lesson changes in another way. It is not part of the roadmap file, so it is not shared.

**First real try.** On 2026-12-30 Claude Code 2.1.358 read four Swedish medical lessons of a copy of a real roadmap, through the real app on Windows. It took 2 minutes 22 seconds and 33 turns, and made 17 proposals. All mistakes that an earlier reading had listed for these lessons were among them, and more. No expert has judged the proposals. Claude Code gave the use as about 1 US dollar at API prices.

**Added on 2026-12-31.** The link names a folder of its own, `assistant` in the folder of the app. Without one Claude Code opens in the home folder, and its documentation says that trust given there is not kept, so it asked every time. A window that is still open can take the next request: the learner writes "next", and the assistant looks at the list again.

**Not tested.** Codex, macOS and Linux, and a whole roadmap in one go.

**After this.** Making whole roadmaps through the same connection: [0028](0028-build-with-your-own-assistant.md).
