# 0002: Tauri 2 and local models (Phase 0, experiment a)

Date: 2026-12-23. State: accepted for Windows. The web views of macOS and Linux are still untested.

**Question.** Can Tauri 2 draw everything, play music, keep working in the background and run a local model? If not, SPEC 4.4 says to change to Electron.

**Computer.** Windows 11, Intel i7-8650U (4 cores), 16 GB memory, no separate graphics card, WebView2 159. Release build of the app, driven by `evals/desktop/drive.mjs`.

| Check                               | Result                                                  |
| ----------------------------------- | ------------------------------------------------------- |
| Installer (NSIS, unsigned)          | 5.4 MB, limit 25 MB                                     |
| Start until usable                  | 1.9 s, limit 3 s                                        |
| Map with 100 steps                  | drawn in 1.2 s                                          |
| One visual per library              | 10 of 10                                                |
| Short tune                          | played to its end without an error, not judged by ear   |
| Injected script, outside connection | both blocked by the content security policy             |
| 20 minute job, window minimised     | 1,200 of 1,200 beats, longest gap 1.06 s for a 1 s beat |
| Qwen 3.5 4B and Gemma 4 E4B         | out of memory here, measured on a second computer below |

The first attempt ran the job and Qwen together. Both were stopped because the computer ran out of memory: about 500 MB was free, with many other programs open. The job was then repeated alone and finished. The models were not repeated on this computer.

**Model timings.** Second computer: Windows 11, Intel Xeon W-2255 (10 cores), 128 GB memory. The llama.cpp program for the processor was used, so its graphics card did not help. One run each, same step, same prompt (`step-writer/1`).

| Measure                   | Qwen 3.5 4B | Gemma 4 E4B |
| ------------------------- | ----------- | ----------- |
| Load                      | 4.7 s       | 4.9 s       |
| First word                | 6.5 s       | 4.0 s       |
| Whole step                | 61.6 s      | 73.0 s      |
| Words per second (tokens) | 14.7        | 12.7        |
| Valid step                | yes         | yes         |
| Quotes found in source    | 3 of 4      | 5 of 5      |

Both are far under the limit of 5 minutes for a first step, but this computer is stronger than the 16 GB reference machine of SPEC 14, so that gate is **not** proven. One run says little about quality: choose the default model after the evaluation of Phase 2. A first Gemma run was thrown away, because the app left the writer page during the run, probably by a click in its window.

**About the minimised window.** On Windows the page never learns that it is minimised. `document.visibilityState` stays "visible" and animations keep running at 60 frames per second. This was confirmed without Playwright, which can fake visibility. So the job result is real, but it does not show what happens when a page is truly hidden, as may happen on macOS and Linux. Keep driving jobs from Rust, and tell the page when it is minimised so it can stop drawing.

**Recommendation.** Stay with Tauri 2 on Windows: nothing here calls for Electron. Both models are fast enough on a strong computer. Decide finally after the web views of macOS and Linux were tried.

**Candidates checked on Hugging Face.** Qwen 3.5 4B and 9B, Qwen 3.8 27B, Gemma 4 E4B, 12B and 31B, and gpt-oss 20B all exist as GGUF files with an Apache-2.0 licence. llama.cpp 1.2.0 (build b13368) starts on this computer.

**Learned on the way**

- llama.cpp stable releases carry no programs, only the name of a build that does. That build has no version for Macs with Intel processors.
- The abcjs player loads its piano samples from a website, which breaks offline use. The app plays plain tones instead. Phase 1 kept them: samples would add several megabytes, and the tones are enough to follow a tune.
- React Flow's `useNodesInitialized` stayed false for a small map, so the map checks the page itself.
- JSXGraph contains `eval`. The policy blocks it, and our wrapper does not need it.
- The page can only name a model from a list. It can never pass a path or a program to the core.

**Not tested.** The web views of macOS and Linux. CI builds the app for both, but a build does not test them. Timing on a computer with 16 GB.
