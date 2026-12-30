import { writeRoadmapFile, type Content } from "@mindroads/format";
import { Button, Notice } from "@mindroads/ui";
import { useId, useState } from "react";
import { hubLink, inDesktopApp } from "../host.ts";
import { useT } from "../i18n.tsx";

// This file must never import learner data, such as progress.ts (hard rule 3).

const KEPT = "mindroads.hub";
/** The hub that a build of the app knows, once there is one for everybody. */
const usual = (import.meta.env["VITE_HUB_URL"] as string | undefined) ?? "";
const addressOf = (typed: string): string | null => {
  const text = typed.trim();
  try {
    const url = new URL(/^https?:\/\//.test(text) ? text : `https://${text}`);
    // Some browsers accept a host with spaces in it.
    return /^(localhost|[a-z\d-]+(\.[a-z\d-]+)+)$/.test(url.hostname) ? url.origin : null;
  } catch {
    return null;
  }
};

/** Hands the roadmap to the hub. There, in the browser, the person looks at it and decides. */
export const ShareRoadmap = ({ content }: { content: Content }) => {
  const { t } = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [hub, setHub] = useState(() => localStorage.getItem(KEPT) ?? usual);
  const [state, setState] = useState<"busy" | "sent" | { problem: string } | null>(null);
  if (!inDesktopApp) return null;
  const send = async () => {
    const address = addressOf(hub);
    if (!address) return setState({ problem: t("share.address") });
    setState("busy");
    try {
      await hubLink.send(address, await writeRoadmapFile(content));
      localStorage.setItem(KEPT, address);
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
      <form
        id={id}
        hidden={!open}
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <p>{t("share.what")}</p>
        <label htmlFor={`${id}hub`}>{t("share.hub")}</label>
        <input
          id={`${id}hub`}
          value={hub}
          required
          inputMode="url"
          placeholder="https://"
          spellCheck={false}
          onChange={(e) => setHub(e.target.value)}
        />
        <Button type="submit" kind="primary" disabled={state === "busy"}>
          {t("share.go")}
        </Button>
        {state === "sent" && <p role="status">{t("share.sent")}</p>}
        {state && typeof state === "object" && (
          <Notice tone="error">
            <p>{state.problem}</p>
          </Notice>
        )}
      </form>
    </div>
  );
};
