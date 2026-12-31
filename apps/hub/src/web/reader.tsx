import type { Source, Step } from "@mindroads/format";
import { directionOf } from "@mindroads/i18n";
import { helpFor } from "@mindroads/learning";
import { StepTest, StepView, isQuestion, type HelpRule } from "@mindroads/renderers";
import { Button } from "@mindroads/ui";
import { useMemo, type ReactNode } from "react";
import { useDark } from "./dark.ts";
import { WordHelp } from "./words-box.tsx";
import { useT } from "./words.ts";

const coach: HelpRule = (now) => helpFor("coach", now);

/** A lesson and its test. */
export const LessonText = ({
  step,
  sources,
  number,
  language,
  testing,
  onTest,
  onFinish: finish,
  children,
}: {
  step: Step;
  sources: Record<string, Source>;
  number: number;
  language: string;
  testing: boolean;
  onTest: (on: boolean) => void;
  onFinish: () => void;
  /** After the test, before the end. */
  children?: ReactNode;
}) => {
  const { t, locale } = useT();
  const isDark = useDark();
  const look = useMemo(
    () => ({
      number,
      dark: isDark,
      locale,
      say: t,
      language: { lang: language, dir: directionOf(language) },
    }),
    [number, isDark, locale, t, language],
  );
  const questions = useMemo(
    () => step.blocks.filter(isQuestion).map((block) => ({ block, claims: step.claims })),
    [step],
  );
  return (
    <>
      {testing ? (
        <StepTest
          questions={questions}
          look={look}
          help={coach}
          words={{
            allRight: t("test.allRight"),
            missed: t("test.missed"),
            finish: t("test.finish"),
          }}
          onAnswer={() => undefined}
          onDone={finish}
          onBack={() => onTest(false)}
        />
      ) : (
        <>
          <WordHelp key={step.id} from={language} />
          <StepView step={step} sources={sources} look={look}>
            {questions.length > 0 && (
              <section className="hub-test">
                <h2>{t("test.title")}</h2>
                <p>{t("test.intro", { count: questions.length })}</p>
                <Button kind="primary" onClick={() => onTest(true)}>
                  {t("test.start")}
                </Button>
              </section>
            )}
            {children}
            <p>
              <Button kind={questions.length > 0 ? "quiet" : "primary"} onClick={finish}>
                {t(questions.length > 0 ? "test.without" : "step.finish")}
              </Button>
            </p>
          </StepView>
        </>
      )}
    </>
  );
};
