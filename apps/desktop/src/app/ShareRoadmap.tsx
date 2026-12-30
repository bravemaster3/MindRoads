import { writeRoadmapFile, type Content } from "@mindroads/format";
import { Button, Notice } from "@mindroads/ui";
import { useId, useState } from "react";
import { hubLink, inDesktopApp } from "../host.ts";
import { useT } from "../i18n.tsx";
import { keepOnline, useAccount } from "./account.ts";
import { AccountProblem, SignIn } from "./AccountPage.tsx";

// This file must never import learner data, such as progress.ts (hard rule 3).

/** Puts the roadmap online for its person only. There, in the browser, they decide who sees it. */
export const ShareRoadmap = ({ content }: { content: Content }) => {
  const { t } = useT();
  const id = useId();
  const { hub, person } = useAccount();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"busy" | "sent" | { problem: string } | null>(null);
  if (!inDesktopApp) return null;
  const go = async () => {
    setState("busy");
    try {
      if (person) await hubLink.open(hub, await keepOnline(content));
      else await hubLink.send(hub, await writeRoadmapFile(content));
      setState("sent");
    } catch (error) {
      setState({ problem: t("share.problem", { reason: String(error) }) });
    }
  };
  return (
    <div className="mr-tohub">
      <Button aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {t("share.title")}
      </Button>
      <div id={id} hidden={!open} className="mr-tohub-open">
        <p>{t(person ? "share.whatIn" : "share.what")}</p>
        {!person && <AccountProblem />}
        <div className="mr-account-row">
          {!person && <SignIn />}
          <Button
            kind={person ? "primary" : "secondary"}
            disabled={state === "busy"}
            onClick={() => void go()}
          >
            {t(person ? "share.go" : "share.without")}
          </Button>
        </div>
        {state === "sent" && <p role="status">{t("share.sent")}</p>}
        {state && typeof state === "object" && (
          <Notice tone="error">
            <p>{state.problem}</p>
          </Notice>
        )}
      </div>
    </div>
  );
};
