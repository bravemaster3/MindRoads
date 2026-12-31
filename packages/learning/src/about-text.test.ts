import { expect, it } from "vitest";
import { asksAboutText } from "./sitting.ts";

it("knows a question about an article that is not here", () => {
  for (const text of [
    "Hur doldes randomiseringen i denna studie?",
    "Vad drar författarna för slutsats?",
    "Efter hur många timmar, enligt figur 1?",
    "What did the authors conclude?",
    "Que concluent les auteurs ?",
  ])
    expect(asksAboutText(text), text).toBe(true);
});
it("leaves a question alone that can be answered", () => {
  for (const text of [
    "Vilken behandling är lämpligast?",
    "Vad är en fall-kontrollstudie?",
    "En kvinna deltar i en studie om blodtryck. Vad betyder NNT?",
    "Which drug lowers blood pressure?",
  ])
    expect(asksAboutText(text), text).toBe(false);
});
