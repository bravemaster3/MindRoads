# 0025: Sums in lessons about health

Date: 2026-12-30. State: accepted, asked for by the owner. Adds to [0022](0022-corrections.md).

**Why.** A lesson for a medical exam calculated kidney function with a formula that does not exist. Corrected, it made up another one. Solving the example a second time did not help: the same model used the same wrong formula twice, and the sums were right. Other lessons had made up percentages for the effect of a medicine.

**What.** When a course is about health, a calculation stays only if one of these holds:

- The formula stands in a page, a file or a correction that the course was given, with the same name and the same constants.
- It is a plain definition from a short list in the code, such as NNT or the ankle brachial index.
- It uses a dose that was given.

Code decides this, not the model. A question that fails is left out. An example that fails is replaced by a short case about a person, or left out. Other subjects calculate as before.

**Wrong words.** "The word is A, not B" taught the model the word B. Now code takes B out before the model reads the correction, and looks for B in what comes back. This works for sentences that begin with "The word", in English, Swedish, French, Spanish and German.

**Limits.** Right calculations are lost too, when their formula was not given. A made up formula inside an explanation is sent back once, and stays if the model repeats it. An invented number without a calculation is not found.
