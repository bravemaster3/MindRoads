# 0018. Click a word to see it in another language

Date: 2026-12-28, changed 2026-12-29. Status: accepted.

Somebody who studied a field in one language and now learns in another knows the ideas, but not the words. First the important terms of each lesson got their word in brackets. The owner found that this is in the way when nobody needs it, so a click replaced the brackets.

- The learner chooses one language for all roadmaps, on the map, in a lesson or in the box of a word. A click or a tap on a word shows that word. A selection shows what is selected: an expression of up to 5 words, or a sentence or more, up to 1000 characters. A word that was cut at the end of a selection is completed. Without a mouse the word can be written.
- A right click was considered and left out. Phones have none, and with a mouse it would take the place of the menu for copying.
- On a touch screen a selection first shows a button, "Translate". The selection is still growing then, and the own menu of the phone stands beside it and stays as it is. Below 600 px the box is a sheet at the bottom of the screen, and the page moves up when the sheet would cover the word.
- The lesson stays as it is. The words stand beside it, one document for each roadmap and pair of languages. The format did not change, and nothing of this is published.
- For a word or an expression three places are asked, in this order. The words that the model prepared when the lesson was opened, which fit the lesson. Then Wiktionary and Wikipedia, which are free, need no key and answer any web page, but do not know the sentence. Then the model, for one word in its sentence. A sentence goes to the model at once. Three words or more are translated and not explained: asked to explain "penicillin är standard", Gemma gave the whole sentence. The box says which one it was.
- When a word was prepared as a part of an expression ("hjärtsvikt" in "akut hjärtsvikt"), the box names that expression too. A form leads to its word ("behandlas" to "behandla"). A long word that no dictionary has is cut in two, and the box says that the parts can mean something else together.
- When there is nothing in the language of the learner, the English word is shown and named as English.
- Answers are kept on this computer. A word that is looked up goes to Wikimedia, and the note beside the choice says so.
- Questions of the test have no box, because an exam has none either.

**Tried with real words.** Of 20 Swedish words from the medical course, English Wiktionary had 19. The language links of Wikipedia and Swedish Wiktionary together gave French for 16. Folkets lexikon had 9, so it is not used. A look takes 4 to 12 requests and under a second.

**Online later, and on phones.** What a reader points at is found in `packages/renderers`, so the hub can use the same taps, selections and button.

- Words: the dictionaries need no model. Sending the prepared words along with a shared lesson needs an optional part in the format, and the owner decides about that with the hub.
- Sentences: the hub has no model, and a paid translation service is no option. The translator inside browsers is not on phones either: Chrome has it on computers only and Safari not at all (checked 2026-12-28 at developer.chrome.com and caniuse.com). So the app of the author can translate the lesson once, and the hub shows the matching part of that translation. This also needs the format.
- For any other language the "Translate" of the phone itself stays within reach, because its menu is never blocked.

**On the hub, added 2026-12-31.** A reader chooses a language above a lesson, and a click on a word shows it. It is off until then.

- The browser asks Wiktionary and Wikipedia itself. The hub never learns which words somebody does not know, and its server makes no requests for readers. The page of privacy says so, and the security policy of the pages allows these two sites and no others.
- `apps/hub` may import `packages/retrieval` for this, and takes only the dictionary from it.
- Finding the word and showing the answer is shared by the app and the hub, in `packages/renderers/src/word-box.tsx`.
- Sentences and prepared words still need the format, as above.
