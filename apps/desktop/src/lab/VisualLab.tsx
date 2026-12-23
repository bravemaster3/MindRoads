import { VisualView, type VisualLabels } from "@mindroads/renderers";
import { Visual } from "@mindroads/format";
import { useCallback, useMemo, useState } from "react";
import { useT } from "../i18n.tsx";
import { Heading } from "./Lab.tsx";
import { samples } from "./samples.ts";

const Item = ({
  index,
  dark,
  labels,
  report,
}: {
  index: number;
  dark: boolean;
  labels: VisualLabels;
  report: (index: number, error: string | null) => void;
}) => {
  const sample = samples[index]!;
  const visual = useMemo(() => Visual.parse(sample.visual), [sample]);
  const onResult = useCallback((e: string | null) => report(index, e), [report, index]);
  return (
    <figure
      data-visual={visual.type}
      className="m-0 min-w-0 rounded-lg bg-[color:var(--mr-surface)] p-4"
    >
      <VisualView
        visual={visual}
        altText={sample.altText}
        dark={dark}
        labels={labels}
        onResult={onResult}
      />
      <figcaption className="mt-3 text-[length:var(--mr-text-small)] text-[color:var(--mr-ink-soft)]">
        {sample.altText}
      </figcaption>
    </figure>
  );
};

export const VisualLab = ({ dark }: { dark: boolean }) => {
  const { t } = useT();
  const [results, setResults] = useState<Record<number, string | null>>({});
  const report = useCallback(
    (index: number, error: string | null) => setResults((r) => ({ ...r, [index]: error })),
    [],
  );
  const labels = useMemo<VisualLabels>(
    () => ({
      failed: t("visual.failed"),
      loading: t("visual.loading"),
      play: t("visual.play"),
      stop: t("visual.stop"),
      playFailed: (reason) => t("visual.playFailed", { reason }),
    }),
    [t],
  );
  const errors = Object.entries(results).filter(([, e]) => e !== null);
  return (
    <section>
      <Heading>{t("lab.visuals.title")}</Heading>
      <p data-testid="visuals-ready" role="status" className="mb-4">
        {t("lab.visuals.ready", {
          ready: Object.keys(results).length - errors.length,
          total: samples.length,
        })}
      </p>
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        {samples.map((s, i) => (
          <Item key={s.visual.type} index={i} dark={dark} labels={labels} report={report} />
        ))}
      </div>
      <pre data-testid="visuals-errors" hidden>
        {JSON.stringify(errors.map(([i, e]) => [samples[Number(i)]!.visual.type, e]))}
      </pre>
    </section>
  );
};
