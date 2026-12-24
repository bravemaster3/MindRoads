import type { Claim, Exercise } from "@mindroads/format";

/** Texts the renderers show. The app gives the function, so translations stay in packages/i18n. */
export type RenderKey =
  | "visual.failed"
  | "visual.loading"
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
  | "block.showAnswer"
  | "block.example"
  | "block.showPart"
  | "block.practice"
  | "block.hint"
  | "practice.choiceMany"
  | "block.check"
  | "block.right"
  | "block.notYet"
  | "block.yourAnswer"
  | "block.explainBack"
  | "block.mention"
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
  | "step.minutes";
export type Say = (key: RenderKey, values?: Record<string, string | number>) => string;
