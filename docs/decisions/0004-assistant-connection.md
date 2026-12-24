# 0004: Claude Code connected to Mindroads tools (Phase 0, experiment c)

Date: 2026-12-23. State: accepted for the tools, open for the launcher.

**Question.** Can the user's own Claude Code build a step through our tools, with our checks in force?

**Method.** Claude Code 2.1.357 ran with every built in tool switched off and only four Mindroads tools allowed: `get_authoring_guide`, `list_requests`, `add_source`, `save_step`. The prompt was "Build my Mindroads request. Use the Mindroads tools only. Use one or two Wikipedia pages as sources."

**Result.** One run, successful at the first `save_step`.

| Measure                       | Value                                                     |
| ----------------------------- | --------------------------------------------------------- |
| Time reported by Claude Code  | 28 s                                                      |
| Turns                         | 6                                                         |
| Pages fetched by our own code | 2 (Orbit, Weightlessness)                                 |
| Claims with a matched quote   | 5 of 6                                                    |
| Claim without a quote         | 1, sent as unsourced by the assistant and stored that way |

Automatic tests also show that a made up quote is refused and that nothing is saved.

**Recommendation.** Keep MCP as planned in SPEC 7.6, and share these tool definitions.

**Not tested**

- Codex. It is installed here, but only Claude Code was in the scope of this experiment.
- The Rust launcher with a local socket and token. This run used a small Node program, which the finished app must not need.
- More than one run, or a whole roadmap.
