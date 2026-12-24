import { StationList, TransitMap, type Station, type Track } from "@mindroads/renderers";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useT } from "../i18n.tsx";
import { Heading } from "./Lab.tsx";

const STAGES = 10;
const PER_STAGE = 10;
const wide = window.matchMedia("(min-width: 768px)");

export const MapLab = () => {
  const { t } = useT();
  const [isWide, setWide] = useState(wide.matches);
  const [ms, setMs] = useState<number | null>(null);
  useEffect(() => {
    const change = () => setWide(wide.matches);
    wide.addEventListener("change", change);
    return () => wide.removeEventListener("change", change);
  }, []);
  const [stations, tracks] = useMemo((): [Station[], Track[]] => {
    const made: Station[] = [];
    const links: Track[] = [];
    for (let i = 0; i < STAGES * PER_STAGE; i += 1) {
      const state = i < 23 ? "done" : i === 23 ? "next" : "todo";
      const stage = Math.floor(i / PER_STAGE);
      made.push({
        id: `s${i}`,
        title: `${t("lab.map.stage", { number: stage + 1 })}, ${t("lab.map.step", { number: i + 1 })}`,
        stage,
        state,
        stateLabel: t(`lab.map.${state}`),
      });
      if (i > 0) links.push({ from: `s${i % 10 === 5 ? i - 2 : i - 1}`, to: `s${i}` });
      if (i % 10 === 6) links.push({ from: `s${i - 2}`, to: `s${i}` });
    }
    return [made, links];
  }, [t]);
  const ready = useCallback((value: number) => setMs(Math.round(value)), []);
  const label = t("lab.map.label", { count: stations.length });
  return (
    <section>
      <Heading>{t("lab.map.title", { count: stations.length })}</Heading>
      {isWide && (
        <>
          <p data-testid="map-time">{ms !== null && t("lab.map.drawn", { ms })}</p>
          <div className="h-[70vh] rounded-lg border border-[color:var(--mr-rule)]">
            <TransitMap stations={stations} tracks={tracks} label={label} onReady={ready} />
          </div>
        </>
      )}
      <details open={!isWide} className="mt-6">
        <summary className="min-h-11 cursor-pointer py-2">{t("lab.map.list")}</summary>
        <StationList stations={stations} label={label} />
      </details>
    </section>
  );
};
