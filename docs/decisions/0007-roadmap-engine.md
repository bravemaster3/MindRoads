# 0007 Roadmap engine

Date: 2026-12-24. Status: accepted, evaluation over many topics still to come.

## The next job follows from what is missing

A project is one document. After every job it is saved whole, and `nextJob(project)` works out what comes next from what is not there yet. There is no separate queue that could disagree with the content. Closing the app loses at most the job that was running.

Jobs: scope, search, stages, steps of one stage, then for each step write, check and draw. The learner looks over the plan before anything is written, and can learn the first step while the rest is written.

## The engine runs in the page

It is TypeScript in the web view, not in the core and not in a worker, because a worker cannot call Tauri. It waits for answers of the core and uses no page timers, so a hidden window should not slow it down. That still has to be measured with a real roadmap.

## Storage

SQLite in the core with one table of documents (kind, id, value). The core does not know what is in them. The web version has no engine and keeps opened files in the browser.

## What code does, because models do it badly

Each of these came from reading real output:

| Seen in real output                                        | Answer                                                                                                                                  |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| The marked answer of a question was wrong                  | A second request solves the question without seeing the answer. If they differ, the question is removed. The same for tasks about order |
| Wrong sums                                                 | The model writes the calculation, code works it out                                                                                     |
| The same words until the space was full                    | Found by code, asked again                                                                                                              |
| A list of quotes that proved something the text never said | A fact must share its words with the paragraph it belongs to                                                                            |
| "Ownership" found laws about guns                          | The scope names the field, and every search carries it. A page must speak about the question                                            |
| Rust treated as a human language                           | The kinds have names that cannot be mixed up                                                                                            |
| A program instead of a drawing                             | Refused in code. Outside programming, code becomes a concept map                                                                        |
| A judge that says yes too easily                           | It must first write what is missing. If something is, "supported" becomes "partly supported"                                            |

The second look uses the same model, so it can share a mistake with the first. A step can still contain a wrong sentence. Facts without a source are marked, not removed.

## First measurements

Gemma 4 E4B on the processor of a strong Windows computer, one topic each, so this shows that it works and not how good it is on average.

|                                                      | Result                                                                                                         |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Release app, "Sensors and electronics", quick        | Plan of 6 steps after 121 s                                                                                    |
| App killed while it wrote, opened again              | Same plan, went on                                                                                             |
| First step ready, with the kill and the second start | 278 s                                                                                                          |
| llama-server left running after the kill             | No                                                                                                             |
| "Ownership and borrowing in Rust", without the app   | First step after 289 s                                                                                         |
| "Everyday French", without the app                   | First step after 287 s. Its questions were all removed by the second look, so the writer now makes three tasks |

With longer lessons, "Chords and scales on the piano", three lessons read by hand:

|                                          | Result                                                                    |
| ---------------------------------------- | ------------------------------------------------------------------------- |
| Writing one lesson, without a second try | About 180 s                                                               |
| First lesson ready, with second tries    | 593 s, above the goal of 5 minutes                                        |
| Facts with a supporting source           | 7 of 21, far below the goal of 80%                                        |
| Wrong statements found                   | One: a fifth stacked on the third instead of on the root                  |
| Music drawings                           | Notes one after the other instead of a chord, and bars that do not add up |
| A lesson lost because of one bad task    | Yes, three tries. Now only the task is dropped                            |

This model is good enough to show the way and not good enough for the default. A larger model has to be measured next.

## Languages

Searches are in English. For another language, the article in that language is found through the links of the encyclopedia itself, not by searching with English words.
