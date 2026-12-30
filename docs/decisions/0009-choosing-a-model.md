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

## Why these three models

Measured on the second computer of [0002](0002-tauri-and-local-models.md) with 16,384 parts of context. Speeds are parts of words written per second. The card is an RTX A4000 with 16 GB, the processor a Xeon W-2255 with 20 threads.

| Model       | Card | Processor | Memory on the card | Memory without a card | Lessons made | Lessons without a task | Facts with support |
| ----------- | ---- | --------- | ------------------ | --------------------- | ------------ | ---------------------- | ------------------ |
| Gemma 4 E2B | 75   | 21        | 1.6 GB             | 2.8 GB                | 6 of 6       | 3                      | 15 of 31           |
| Gemma 4 E4B | 58   | 13        | 3.3 GB             | 5.6 GB                | 6 of 6       | 0                      | 8 of 33            |
| Gemma 4 12B | 32   | 5.7       | 7.5 GB             | 13.7 GB               | 6 of 6       | 0                      | 11 of 19           |
| Qwen 3.5 4B | 64   | 15        | 3.2 GB             | 4.7 GB                | 6 of 6       | 0                      | 5 of 25            |
| Qwen 3.5 9B | 47   | 9.5       | 5.5 GB             | 8.2 GB                | 5 of 6       | 0                      | 9 of 19            |

Six topics, one lesson each, all models with the same code and the same pages: Rust, French for Paris, Bayesian statistics, jazz harmony, repairing a bicycle in French, and vegetables at home in Swahili. The lessons on Rust, French and the bicycle, and the tasks on statistics, were read by the assistant that built this. Nobody who knows the subjects has read them. Jazz and Swahili were not judged.

- Qwen 3.5 4B wrote about car tyres in a bicycle lesson, taught "Eiffel Tower" as French, and said that Rust frees a value when it is moved. Left out.
- Qwen 3.5 9B explained the French R with the tip of the tongue, made the same mistake about Rust, and could not plan one topic. It is larger and slower than Gemma 4 E4B. Left out.
- Gemma 4 E4B explained the gears of a bicycle the wrong way round.
- Gemma 4 12B had the fewest wrong statements, and one wrong result in a pointless number task. Languages have no number tasks any more.
- Gemma 4 E2B wrote short, mostly right lessons. Half of them lost all their tasks in the check.

The support of a fact is judged by the same model that wrote it, so that column does not compare the models fairly. No model comes near the goal of 80% in SPEC 14.

## Not proven

- The times for other computers are careful guesses until the model has run there. Nothing was tried on a computer with 8 or 16 GB, on another card than NVIDIA, on a graphics part without its own memory, or on macOS and Linux.
- Six lessons are few. A full evaluation with labelled claims has to confirm the order.
