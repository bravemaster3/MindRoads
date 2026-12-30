# Mindroads

Local first learning app (Tauri 2, thin Rust core, TypeScript) plus community hub. Full spec: SPEC.md.
Read docs/STATUS.md first, then only the SPEC sections you need.
New computer, or a tool is missing: follow docs/SETUP.md.

## Rules that are easy to forget

- Roadmap content never contains HTML or code that runs. Visuals are specs.
- packages/format has no dependencies on other packages. The hub never imports engine or providers.
- Publishing code never imports learner data.
- Desktop abilities go through packages/host. No business rules in Rust. See SPEC 4.4.
- A citation is shown only after the quote was matched in code against a page we fetched.
- All interface text goes through packages/i18n. Use the plain vocabulary in SPEC 9.1.
- No em or en dashes in interface text, docs or generated prose.
- Never request, read or store Claude or ChatGPT logins. See SPEC 7.6.
- No stubs shown as features. If it is unfinished, hide it and write it in docs/STATUS.md.

## Way of working

- Check current documentation before using a library or a model name. Do not rely on memory.
- Small commits. Tests with the change. Run typecheck, lint and tests before saying done.
- For interface work, open it and look at 360, 768 and 1440 px, light and dark.
- Report real output, including failures. Say what you could not test.
- Architectural changes need a short record in docs/decisions/.
- Ask the owner before: adding a paid service, changing the format, weakening a hard rule,
  deleting data, or publishing anything.

## Commands

- `pnpm install`, then `pnpm app` (desktop app) or `pnpm dev` (interface in a browser)
- `pnpm check:setup` (what this computer still needs), `pnpm get:models` (local test models)
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test`, `pnpm check:prose`
- `pnpm test:screens` (Playwright at 360, 768 and 1440 px). With Edge: set `PW_CHANNEL=msedge`
- `pnpm hub` (the hub on http://localhost:4180 without Docker, the sign-in link is printed), `pnpm test:hub` (its screens)
- `pnpm get:meaning` (the small model for search across languages on the local hub, 135 MB)
- `pnpm check:deploy` (builds and tries the Docker files, with backup and restore. Needs Docker)
- `pnpm eval:quotes` (20 real pages, needs internet the first time), `pnpm eval:examples` (quotes of the examples)
- `pnpm eval:generate "Topic" --model gemma` (makes a real roadmap without the app, read the result)
- `pnpm eval:subjects gemma-4-e2b` (does a model know what kind of subject a topic is, half a minute)
- Rust: `cargo test`, `cargo clippy` in `apps/desktop/src-tauri`. Tests also write `src/generated`
- `pnpm --filter @mindroads/desktop tauri build`
- The repository may sit in a synced folder: set `CARGO_TARGET_DIR` outside it.
