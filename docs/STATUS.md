# Status

Updated: 2026-12-23. **Phase 0 is not finished.**

## Done

- Monorepo, lint rules with package boundaries, formatting, CI file, English and French text, design tokens with a component page in light and dark.
- `format`: step, claim, source, seven exercise kinds and ten visual types. The roadmap, versions, diff and merge belong to Phase 1.
- `retrieval`: page text extraction and quote matching. `host`: network guard for Node.
- `engine`: step draft, first writer prompt, conversion to a valid step. `providers`: llama-server only.
- `mcp-tools`: four tools, tried with Claude Code.
- Desktop core in Rust: model process and job clock.
- Coolify deployment plan in SPEC 10.1.
- Setup guide for a new computer: [SETUP.md](SETUP.md), with `pnpm check:setup` and `pnpm get:models`.
- Decision records: [Coolify](decisions/0001-deploy-hub-with-coolify.md), [Tauri and models](decisions/0002-tauri-and-local-models.md), [quotes](decisions/0003-quote-matching.md), [assistant](decisions/0004-assistant-connection.md).

## Left in Phase 0

1. Timing of two local models. Needs about 6 GB of free memory. Get them with `pnpm get:models qwen3.5-4b gemma-4-e4b`.
2. CI green on GitHub, which needs a push.
3. The visuals, sound and job on macOS and Linux.

## Next

Phase 1: format and renderers.

## Known problems

- The app opens on a page with checks. It cannot create a roadmap, on purpose.
- If the app crashes, llama-server may keep running. A normal close stops it. Fix in Phase 2 with a Windows job object and its equivalents.
- The desktop core has no network guard yet, because it fetches no pages. It needs one before Phase 2 fetches from the app.
- A minimised window keeps drawing and wastes battery. The core should tell the page when it is minimised (Phase 2).
- On the large map, a line that turns to the next row can cross a step name. Fix in Phase 3.
- Claims with a matched quote are stored as "partly supported" until the judge exists (Phase 2).
- pnpm warns that `enableGlobalVirtualStore` gets a new name in pnpm 13.
- `domutils` is pinned in `pnpm-workspace.yaml` because of known vulnerabilities.
