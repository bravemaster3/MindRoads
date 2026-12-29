import { HELP_STYLES, helpFor, type HelpStyle } from "@mindroads/learning";
import type { HelpRule } from "@mindroads/renderers";
import { Info } from "@mindroads/ui";
import { useT } from "../i18n.tsx";
import { setHabits, useProgress } from "./progress.ts";

/** The rules for each style, as the question screen asks for them. */
export const RULES = Object.fromEntries(
  [...HELP_STYLES, "alone" as const].map((style) => [
    style,
    (now: Parameters<HelpRule>[0]) => helpFor(style, now),
  ]),
) as Record<HelpStyle | "alone", HelpRule>;

/** How much help the learner wants. It counts for every test and review. */
export const ChooseHelp = () => {
  const { t } = useT();
  const { help } = useProgress().habits;
  return (
    <div className="mr-help">
      <div className="mr-headed">
        <h3 id="help-style">{t("help.title")}</h3>
        {help !== "show" && <Info label={t("info.open")}>{t(`help.${help}Note`)}</Info>}
      </div>
      <div className="mr-switch" role="group" aria-labelledby="help-style">
        {HELP_STYLES.map((style) => (
          <button
            key={style}
            type="button"
            aria-pressed={help === style}
            onClick={() => setHabits({ help: style })}
          >
            {t(`help.${style}`)}
          </button>
        ))}
      </div>
      {/* This one has a price, so it is said without asking. */}
      {help === "show" && <p>{t("help.showNote")}</p>}
    </div>
  );
};
