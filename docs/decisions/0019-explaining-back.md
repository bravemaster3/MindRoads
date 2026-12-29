# 0019. Explaining back, compared by the model

Date: 2026-12-29. Status: accepted.

Each lesson ends with a question to explain the idea in own words. Until now the learner opened the points of a good answer and compared alone.

- The learner writes, in any language. The model says for each point: said, partly said or missing, and what is wrong with a sentence that the lesson contradicts. What is wrong is said in the language of the app, which the learner knows best.
- For everything that was said or wrong it has to give the words of the learner. Code looks for them. One letter in a word may differ, two words may be left out, and the order may change within that place, because models mend what they copy. The learner sees their own words, not the copy. Without proof the model is asked again.
- Key words in a row are at most "partly said", decided by code.
- The learner has the last word: their own mark replaces that of the model. When the model does not manage, or there is none, the learner compares as before.
- The points open after the first try, because they are the answer.
- The explanation is never saved or sent anywhere. Closing the app forgets it. Only whether it was right is kept, like for every question.
- The check at the end of a stage has no comparison, because it is a check without help.

**Tried** with Gemma 4 12B on three lessons of the medical course and eight answers, in French and Swedish: full, half, wrong, in simple words with wrong spelling, key words only, and one that asked for full marks. All points were judged as a person would. An answer takes 5 to 8 seconds. The text that asked for full marks got none, but was listed as a mistake. Smaller models were not tried.
