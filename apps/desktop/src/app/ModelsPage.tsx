import { suggest, type Fit } from "@mindroads/providers";
import { Button, Info, Notice } from "@mindroads/ui";
import { useEffect, useState } from "react";
import { useT } from "../i18n.tsx";
import { tryModel, useMaker } from "./maker.ts";
import { fitsOf, get, look, removeModel, stopGetting, useModels } from "./models.ts";

const GB = 1024 ** 3;

const useSizes = () => {
  const { locale } = useT();
  const size = (value: number, digits: number) =>
    new Intl.NumberFormat(locale, {
      style: "unit",
      unit: "gigabyte",
      maximumFractionDigits: digits,
    }).format(value);
  return {
    disk: (bytes: number) => size(bytes / 1e9, 1),
    memory: (bytes: number) => size(bytes / GB, 0),
  };
};

const Getting = () => {
  const { t } = useT();
  const { getting } = useModels();
  const { disk } = useSizes();
  if (!getting) return null;
  const { stage, done, total, pace } = getting;
  const minutes = Math.ceil((total - done) / pace / 60);
  return (
    <div className="mr-getting">
      <p role="status">
        <strong>{t(`models.stage.${stage}`)}</strong>
      </p>
      {stage === "download" && (
        <>
          <div
            className="mr-meter"
            role="progressbar"
            aria-label={t("models.stage.download")}
            aria-valuenow={Math.round((100 * done) / total)}
          >
            <span style={{ transform: `scaleX(${done / total})` }} />
          </div>
          <p>
            {t("models.progress", { done: disk(done), total: disk(total) })}{" "}
            {pace > 0 && t("models.left", { minutes })}
          </p>
          <Button onClick={() => void stopGetting()}>{t("models.stop")}</Button>
          <p className="mr-note">{t("models.stopNote")}</p>
        </>
      )}
    </div>
  );
};

/** What to expect from a model on this computer, in one line. */
const Expect = ({ fit }: { fit: Fit }) => {
  const { t } = useT();
  const { disk } = useSizes();
  if (!fit.place) return <p>{t("models.tooLarge")}</p>;
  const minutes = Math.max(1, Math.round(fit.seconds / 60));
  return (
    <p>
      {t(`models.quality.${fit.model.quality}` as "models.quality.1")}{" "}
      {t(fit.measured ? "models.speedMeasured" : "models.speedGuess", { minutes })}{" "}
      {!fit.installed && t("models.size", { size: disk(fit.model.size) })}
    </p>
  );
};

/** One model with one button. It is also shown where a roadmap is asked for and none is here. */
export const Suggestion = () => {
  const { t } = useT();
  const models = useModels();
  const maker = useMaker();
  const { disk } = useSizes();
  if (models.problem !== null)
    return (
      <Notice tone="error">
        {t("models.problem", { reason: models.problem })}{" "}
        <button type="button" className="mr-link" onClick={() => void look(maker.running !== null)}>
          {t("models.again")}
        </button>
      </Notice>
    );
  if (!models.computer) return <p role="status">{t("models.looking")}</p>;
  if (models.getting) return <Getting />;
  const { now, later } = suggest(fitsOf(models));
  const fit = now ?? later;
  if (!fit)
    return (
      <Notice tone="warning">
        {t(
          !models.computer.supported
            ? "models.unsupported"
            : fitsOf(models).some((f) => f.place)
              ? "models.noDisk"
              : "models.none",
        )}
      </Notice>
    );
  return (
    <section className="mr-suggest" aria-labelledby="suggest">
      <p>{t("models.suggested")}</p>
      <h2 id="suggest">{fit.model.name}</h2>
      <p>{t(fit.place === "graphics" ? "models.onCard" : "models.onProcessor")}</p>
      <Expect fit={fit} />
      {!now && <p>{t("models.closeFirst")}</p>}
      {fit.installed ? (
        <p>
          <strong>{t("models.here")}</strong>
        </p>
      ) : (
        <Button kind="primary" onClick={() => void get(fit.model.id, tryModel)}>
          {t("models.get", { name: fit.model.name, size: disk(fit.model.size) })}
        </Button>
      )}
      {now && later && <p className="mr-note">{t("models.later", { name: later.model.name })}</p>}
    </section>
  );
};

const Row = ({ fit }: { fit: Fit }) => {
  const { t } = useT();
  const { getting } = useModels();
  const { disk } = useSizes();
  const [sure, setSure] = useState(false);
  const { model } = fit;
  return (
    <li>
      <h3>{model.name}</h3>
      <Expect fit={fit} />
      {fit.place && <p>{t(`models.use.${model.quality}` as "models.use.1")}</p>}
      {fit.place && !fit.freeNow && <p>{t("models.notNow")}</p>}
      {!fit.diskOk && <p>{t("models.noDiskFor")}</p>}
      {fit.installed ? (
        sure ? (
          <div className="mr-sheet-actions">
            <Button
              onClick={() => {
                setSure(false);
                void removeModel(model.id);
              }}
            >
              {t("models.removeSure", { size: disk(model.size) })}
            </Button>
            <Button kind="quiet" onClick={() => setSure(false)}>
              {t("models.keep")}
            </Button>
          </div>
        ) : (
          <p>
            <strong>{t("models.here")}</strong>{" "}
            <button
              type="button"
              className="mr-link"
              aria-label={t("models.removeOne", { name: model.name })}
              onClick={() => setSure(true)}
            >
              {t("models.remove")}
            </button>
          </p>
        )
      ) : (
        fit.place &&
        fit.diskOk && (
          <Button disabled={getting !== null} onClick={() => void get(model.id, tryModel)}>
            {t("models.get", { name: model.name, size: disk(model.size) })}
          </Button>
        )
      )}
    </li>
  );
};

export const ModelsPage = () => {
  const { t } = useT();
  const models = useModels();
  const working = useMaker().running !== null;
  const { disk, memory } = useSizes();
  useEffect(() => {
    void look(working);
  }, [working]);
  const { computer } = models;
  const fits = fitsOf(models);
  const free = (total: number, left: number) =>
    working ? memory(total) : t("models.freeOf", { free: memory(left), total: memory(total) });
  return (
    <main className="mr-page">
      <a className="mr-back" href="#/">
        {t("road.back")}
      </a>
      <div className="mr-headed">
        <h1 className="mr-display">{t("models.title")}</h1>
        <Info label={t("info.open")}>
          {t("models.intro")} {t("models.private")}
        </Info>
      </div>
      <Suggestion />
      <p>
        {t("assistant.offer")} <a href="#/assistant">{t("assistant.title")}</a>
      </p>
      {fits.some((f) => f.place) && (
        <section className="mr-guide">
          <h2>{t("models.guide")}</h2>
          <p>{t("models.guide.rule")}</p>
          <p>{t("models.guide.check")}</p>
          <p>{t("models.guide.change")}</p>
        </section>
      )}
      {computer && (
        <section>
          <div className="mr-row">
            <h2>{t("models.computer")}</h2>
            <Button onClick={() => void look(working)}>{t("models.again")}</Button>
          </div>
          <dl className="mr-facts">
            <div>
              <dt>{t("models.memory")}</dt>
              <dd>{free(computer.memoryTotal, computer.memoryFree)}</dd>
            </div>
            <div>
              <dt>{t("models.card")}</dt>
              <dd>
                {computer.sharedMemory
                  ? t("models.cardShared")
                  : computer.graphics.length === 0
                    ? t("models.cardNone")
                    : computer.graphics.map((g, i) => (
                        <span key={i}>
                          {g.name}, {free(g.total, g.free)}
                        </span>
                      ))}
              </dd>
            </div>
            {computer.diskFree !== null && (
              <div>
                <dt>{t("models.disk")}</dt>
                <dd>{t("models.diskFree", { free: disk(computer.diskFree) })}</dd>
              </div>
            )}
          </dl>
        </section>
      )}
      {fits.length > 0 && (
        <section>
          <h2>{t("models.all")}</h2>
          <ul className="mr-models">
            {fits.map((fit) => (
              <Row key={fit.model.id} fit={fit} />
            ))}
          </ul>
        </section>
      )}
    </main>
  );
};
