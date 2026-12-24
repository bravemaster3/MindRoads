# 0005: Format, files and combining versions (Phase 1)

Date: 2026-12-23. State: accepted.

**Files.** A `.mindroad` file is a zip with `mindroad.json`, which names the roadmap object, and one canonical JSON file per object, named by its SHA-256 hash. Reading is strict: unknown names, repeated names, extra objects, wrong hashes and JSON that is not canonical are all refused, not repaired. Sizes are checked before anything is unpacked. The zip library is `fflate` (MIT, no dependencies).

**Combining.** Three way, by step id and block id. A block is one unit: two edits of the same block are a clash that the keeper decides. If one side removed what the other edited, it stays and is reported. Property tests with random edits check that the result is always valid and that no new text disappears without a clash.

**Formulas in plots** use a small parser of our own. **Illustrations** are a strict part of SVG that is parsed into a tree, and React builds the elements from that tree. Colours are design tokens only, so drawings are right in dark mode. Neither ever reaches the page as text.

**Different from SPEC 5.2, on purpose**

- `mindmap` and `timeline` are our own lists, not React Flow and Mermaid. They wrap at 360 px and a screen reader hears their order. The library versions shrink until nobody can read them.
- `image` from Wikimedia Commons is shown as a link with its credit, because renderers never use the network. Phase 2 can fetch it through the guarded core.

**Example roadmaps.** Handwritten. Every quote was found on its page with `pnpm eval:examples`. Facts without a source say so in the text.
