# Mindroads

**Learning roadmaps for anything.** AI prepares the road, the learner does the walking.

Mindroads will be a desktop app that turns any topic into a visual roadmap of steps, grounded in real sources, plus a community hub for sharing them. It runs on your own computer and needs no account.

**State:** early foundations. It cannot create a roadmap yet. See [docs/STATUS.md](docs/STATUS.md) for what works, and [SPEC.md](SPEC.md) for the plan.

## Develop

You need Node 24, pnpm 12, Rust (stable) and the [Tauri system packages](https://tauri.app/start/prerequisites/).

```sh
pnpm install
pnpm app    # desktop app
pnpm dev    # interface in a browser
pnpm test
```

All commands are listed in [CLAUDE.md](CLAUDE.md).

## Licence

Software: [Apache-2.0](LICENSE). Shared roadmaps: CC BY-SA 4.0.

[Support Mindroads](https://buymeacoffee.com/bravemaster)
