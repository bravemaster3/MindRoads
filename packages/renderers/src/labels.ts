import type { Claim, Exercise } from "@mindroads/format";

/** Texts the renderers show. The app gives the function, so translations stay in packages/i18n. */
export type RenderKey =
  | "visual.failed"
  | "visual.loading"
  | "visual.copy"
  | "visual.copied"
  | "visual.copyFailed"
  | "visual.play"
  | "visual.stop"
  | "visual.playFailed"
  | "visual.credit"
  | "visual.openPhoto"
  | "visual.fret"
  | "video.play"
  | "video.refused"
  | "video.browser"
  | "visual.leadsTo"
  | "visual.comesFrom"
  | "block.predict"
  | "block.notYetAlone"
  | "help.afterHints"
  | "help.afterTry"
  | "sure.ask"
  | "sure.guess"
  | "sure.think"
  | "sure.sure"
  | "block.showAnswer"
  | "block.example"
  | "block.short"
  | "block.left"
  | "block.partners"
  | "block.howWasIt"
  | "block.hadIt"
  | "block.hadNot"
  | `test.${"question" | "next" | "skip" | "toResult" | "back" | "result" | "missed" | "allRight" | "right" | "notYet" | "finish" | "again"}`
  | "block.practice"
  | "block.hint"
  | "practice.choiceMany"
  | "block.check"
  | "block.right"
  | "block.notYet"
  | "block.yourAnswer"
  | "block.explainBack"
  | "block.mention"
  | `tell.${"yours" | "go" | "yes" | "partly" | "no" | "wrong" | "all"}`
  | "block.project"
  | "block.resource"
  | "block.warning"
  | "block.pairWith"
  | "block.tolerance"
  | "block.maxWords"
  | "block.slot"
  | "claim.title"
  | "claim.open"
  | `claim.${Claim["status"]}`
  | `practice.${Exercise["kind"]}`
  | "info.open"
  | `exam.${"number" | "left" | "several" | "picture" | "article" | "image" | "paper" | "closed" | "mark" | "before" | "next" | "all" | "stateDone" | "stateOpen" | "stateMark" | "handIn" | "sure" | "sureYes" | "sureNo" | "score" | "took" | "takenLate" | "areas" | "wrong" | "allRight" | "yours" | "noAnswer" | "right" | "official" | "gone"}`
  | `lessonExam.${"check" | "yes" | "no" | "official" | "next" | "from"}`
  | "step.minutes";
export type Say = (key: RenderKey, values?: Record<string, string | number>) => string;
