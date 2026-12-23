# Status

Updated: 2026-12-23. **Phase 1 is built. Phase 0 has one open check.**

## Done

- Phase 0: monorepo, lint rules with package boundaries, CI, English and French text, design tokens, desktop core in Rust (model process and job clock), network guard for Node, quote matching, first step writer, four MCP tools, timing of two local models.
- `format`: the whole roadmap, versions, canonical JSON and hashes, comparing, combining, `.mindroad` files, JSON Schema.
- `renderers`: every block type, and every visual type except `simulation`.
- App: home, roadmap and step screens with three example roadmaps (piano, orbits, bread). Progress, opened files and the place in a step are remembered.
- Setup guide for a new computer: [SETUP.md](SETUP.md), tried on a second Windows computer.
- Decision records: [Coolify](decisions/0001-deploy-hub-with-coolify.md), [Tauri and models](decisions/0002-tauri-and-local-models.md), [quotes](decisions/0003-quote-matching.md), [assistant](decisions/0004-assistant-connection.md), [format](decisions/0005-format-files-and-merge.md), [visual direction](decisions/0006-visual-direction.md).

## Left in Phase 0

- The visuals, sound and job on real macOS and Linux computers. CI only builds the app there.

## Next

Phase 2: roadmap engine.

## Not there yet, on purpose

- The app cannot create a roadmap. Nothing in it suggests that it can.
- Choices and numbers are checked. Other exercises show the answer to compare. The full hint ladder, reviews and help styles are Phase 3.
- Progress and opened files live in the web view of the app. They move to the database in Phases 2 and 3.
- Comparing and combining have no screens yet (Phase 6).

## Known problems

- If the app crashes, llama-server may keep running. A normal close stops it. Fix in Phase 2 with a Windows job object and its equivalents.
- The desktop core has no network guard yet, because it fetches no pages. It needs one before Phase 2 fetches from the app.
- A minimised window keeps drawing and wastes battery. The core should tell the page when it is minimised (Phase 2).
- On the large map, a line that turns to the next row can cross a step name. Fix in Phase 3.
- Claims with a matched quote are stored as "partly supported" until the judge exists (Phase 2).
- pnpm keeps linked folders in its store. On Windows, CI does not cache them, because they come back unreadable.
- pnpm warns that `enableGlobalVirtualStore` gets a new name in pnpm 13.
- `domutils` is pinned in `pnpm-workspace.yaml` because of known vulnerabilities.
