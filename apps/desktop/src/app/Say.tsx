import { Button, Notice } from "@mindroads/ui";
import { useState } from "react";
import { assistantLink } from "../host.ts";
import { useT } from "../i18n.tsx";
import { useAssistant } from "./assistant.ts";
import { Copy } from "./AssistantPage.tsx";

/** What to ask the assistant. A window can open with it written, and only the learner sends it. */
export const Say = ({ text }: { text: string }) => {
  const { t } = useT();
  const { heard } = useAssistant();
  const [told, setTold] = useState<"opened" | "unknown" | "failed">();
  const open = () =>
    assistantLink.open(text).then(
      (known) => setTold(known ? "opened" : "unknown"),
      () => setTold("failed"),
    );
  return (
    <>
      {heard.length > 0 && <p>{t("say.again")}</p>}
      <div className="mr-sure">
        <Button kind="primary" onClick={() => void open()}>
          {t("say.open")}
        </Button>
        <div role="status">
          {told && told !== "opened" ? (
            <Notice tone="warning">{t(`say.${told}`)}</Notice>
          ) : (
            <p>{t(told ? "say.opened" : "say.how")}</p>
          )}
        </div>
      </div>
      <p className="mr-note">{t("say.self")}</p>
      <Copy text={text} />
    </>
  );
};
