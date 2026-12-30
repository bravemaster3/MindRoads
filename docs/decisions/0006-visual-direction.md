# 0006: Visual direction

Date: 2026-12-23. State: accepted. The owner asked for a very modern, appealing app that people want to return to.

**Changed from SPEC 11.** The warm paper and field guide look is replaced by a crisp ground, deep ink, bright line colours, rounded cards and a strong display type. The transit map stays the core idea, and becomes the picture on every cover.

**Kept from SPEC 11 and 6.** No gradients, no glass, no emoji as icons. No streaks, guilt or leagues. WCAG 2.2 AA in light and dark.

**What should bring people back**

- Home starts with one large card: the next step, and how many minutes it takes.
- A step opens one idea at a time, and the app remembers the place.
- Finishing fills a station on the cover, names what was learned and offers the next step.

**Type.** Bricolage Grotesque for headings and Figtree for text, both under the Open Font License and bundled, so they work offline. Scripts they do not cover use the fonts of the system.

## Later on 2026-12-24: everything opens

The owner asked that maps and drawings can be explored, for deep subjects too.

- **The roadmap page is one road that scrolls with the page.** Steps that do not need each other stand side by side, topics branch off, and every place opens a panel with the goal, what it covers, what to know first and what it leads to. It is our own component (`SkillMap`), not React Flow: nothing to pan or zoom on a phone, and real lists and buttons for a keyboard and a screen reader. The transit map with 100 steps stays on the checks page.
- **Format, new and optional:** `topics` on a step (label and short explanation, at most 10), and `detail` on the nodes of concept maps, flows and mind maps. Older files stay valid.
- **Flows are drawn like concept maps** (React Flow and ELK) instead of by Mermaid, so that their boxes can be chosen. Mermaid now only draws sequences.
- The marked keys of a keyboard sound. The tones are made on the device.

## 2026-12-30: the hub

The owner asked for an attractive base for the whole site that later pages can build on.

- **The map is the look everywhere.** The first screen has a drawn map, every roadmap the same cover as in the app (`Stations` is now in `packages/ui`), and the rules, privacy and terms are stops on a line.
- **Pages are made of a few parts** in `apps/hub/src/web/layout.tsx`: `TextPage`, `Contact`, `Empty`, `Metro`, `Mark`. The list of classes stands at the top of `hub.css`. Still no gradients.
- **Light or dark** follows the device until somebody presses the button. The choice stays in the browser.
- The tests look at every page from 320 to 1920 px, light and dark.
