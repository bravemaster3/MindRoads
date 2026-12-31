import { Button, Notice } from "@mindroads/ui";
import { useT } from "../i18n.tsx";
import { useMaker } from "./maker.ts";
import { useModels } from "./models.ts";
import { chooseAuto, installUpdate, lookForUpdate, useUpdates } from "./updates.ts";

/** Which version this is, and the next one. */
export const UpdatesPage = () => {
  const { t } = useT();
  const { version, installed, auto, stage, found, progress, problem } = useUpdates();
  const { running } = useMaker();
  const { getting } = useModels();
  const part = progress && progress.total > 0 ? progress.done / progress.total : 0;
  return (
    <main className="mr-page">
      <a className="mr-back" href="#/">
        {t("road.back")}
      </a>
      <h1 className="mr-display">{t("update.title")}</h1>
      {problem !== null && <Notice tone="error">{t("update.problem", { reason: problem })}</Notice>}
      <section className="mr-card-plain mr-account">
        {version !== null && <p>{t("update.here", { version })}</p>}
        {version !== null && !installed && <p>{t("update.source")}</p>}
        {found && (
          <>
            <h2>{t("update.new", { version: found.version })}</h2>
            {found.notes && <p className="mr-update-notes">{found.notes}</p>}
          </>
        )}
        {stage === "looking" && <p role="status">{t("update.looking")}</p>}
        {stage === "latest" && <p role="status">{t("update.latest")}</p>}
        {stage === "installing" && <p role="status">{t("update.installing")}</p>}
        {stage === "getting" && (
          <>
            <p role="status">{t("update.getting")}</p>
            <div
              className="mr-meter"
              role="progressbar"
              aria-label={t("update.getting")}
              aria-valuenow={Math.round(100 * part)}
            >
              <span style={{ transform: `scaleX(${part})` }} />
            </div>
          </>
        )}
        {stage === "ready" && (
          <>
            <p>{t("update.ready")}</p>
            {(running ?? getting) && <Notice tone="info">{t("update.busy")}</Notice>}
            <Button kind="primary" onClick={() => void installUpdate()}>
              {t("update.install")}
            </Button>
          </>
        )}
        {installed && (stage === "idle" || stage === "latest") && (
          <Button onClick={() => void lookForUpdate()}>{t("update.look")}</Button>
        )}
        {installed && (
          <>
            <label className="mr-account-check">
              <input
                type="checkbox"
                checked={auto}
                onChange={(e) => chooseAuto(e.target.checked)}
              />
              {t("update.auto")}
            </label>
            <p className="mr-note">{t("update.autoNote")}</p>
          </>
        )}
      </section>
    </main>
  );
};
