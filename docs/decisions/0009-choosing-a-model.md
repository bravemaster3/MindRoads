# 0009 Choosing a model for each computer

Date: 2026-12-24. Status: accepted. The owner asked for it.

Mindroads is for everybody, so a small model on an ordinary computer is a normal case and not a poor cousin. Nobody should have to know what a model is, make an account or get a key.

## What the app does

1. It looks at the computer: memory, graphics cards with their own memory, disk, processor threads, and how much of each is free at that moment. These numbers stay on the computer.
2. It suggests one model from a short list and says in plain words what to expect. It takes the best one that has room now and writes a lesson within about six minutes. If a better one would have room with other programs closed, it says so.
3. One button downloads it. A stopped download goes on later, and the checksum of the whole file is checked.
4. It tries the model once, so the time for a lesson is measured on that computer. Every later answer keeps that number fresh.

All other models that fit can be chosen as well. A roadmap can change its model halfway. If its model was removed, the best one that is there takes over.

## How

- `apps/desktop/src/models.json` is the only list. The core has it built in, so the page can name a model by its id and can never bring its own address, path or checksum. The script `pnpm get:models` reads the same list.
- The core only measures and downloads. The rule is in `packages/providers/src/suggest.ts`, with tests for several kinds of computers.
- The llama.cpp program with Vulkan replaces the one for the processor only. It is 31 MB, works with cards of NVIDIA, AMD and Intel without other downloads, and also runs without a card. The CUDA version needs more than 600 MB and works with NVIDIA only. If the program fails while it loads a model on the card, it starts again on the processor.
- On Windows the used memory of a card comes from the same counter as in the Task Manager. The library `sysinfo` only knows what our own process uses.
