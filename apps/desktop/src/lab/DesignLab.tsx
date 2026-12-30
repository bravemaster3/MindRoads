import {
  Button,
  LINE_COUNT,
  Notice,
  StationMark,
  lineColour,
  type StationState,
  type Tone,
} from "@mindroads/ui";
import type { ReactNode } from "react";
import { useT } from "../i18n.tsx";

const colours = [
  "paper",
  "surface",
  "sunken",
  "rule",
  "ink-soft",
  "ink",
  "accent",
  "good",
  "warning",
  "error",
  "info",
];
const tones: Tone[] = ["info", "warning", "error", "good"];
const states: StationState[] = ["done", "next", "todo", "waiting"];

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mb-12">
    <h3 className="mt-0 mb-4 text-[length:var(--mr-text-large)] font-bold">{title}</h3>
    {children}
  </section>
);
const Swatch = ({ name, colour }: { name: string; colour: string }) => (
  <div className="w-24 text-[length:var(--mr-text-small)]">
    <div
      className="h-12 rounded-lg border border-[color:var(--mr-rule)]"
      style={{ background: colour }}
    />
    {name}
  </div>
);

const Everything = () => {
  const { t } = useT();
  return (
    <>
      <Group title={t("design.colours")}>
        <div className="flex flex-wrap gap-4">
          {colours.map((c) => (
            <Swatch key={c} name={c} colour={`var(--mr-${c})`} />
          ))}
        </div>
      </Group>
      <Group title={t("design.lines")}>
        <div className="flex flex-wrap gap-4">
          {Array.from({ length: LINE_COUNT }, (_, i) => (
            <Swatch key={i} name={`line-${i + 1}`} colour={lineColour(i)} />
          ))}
        </div>
      </Group>
      <Group title={t("design.type")}>
        {["title", "large", "body", "small"].map((size) => (
          <p
            key={size}
            className="mt-0 mb-3 max-w-[68ch]"
            style={{ fontSize: `var(--mr-text-${size})`, lineHeight: 1.4 }}
          >
            {t("design.sample")}
          </p>
        ))}
        <p className="max-w-[68ch]" style={{ fontFamily: "var(--mr-font-display)" }}>
          {t("design.sample")}
        </p>
      </Group>
      <Group title={t("design.buttons")}>
        <div className="flex flex-wrap gap-3">
          <Button kind="primary">{t("design.primary")}</Button>
          <Button>{t("design.secondary")}</Button>
          <Button kind="quiet">{t("design.quiet")}</Button>
          <Button disabled>{t("design.disabled")}</Button>
        </div>
      </Group>
      <Group title={t("design.stations")}>
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {states.map((s, i) => (
            <li key={s} className="flex items-center gap-3">
              <StationMark state={s} stage={i} /> {t(`lab.map.${s}`)}
            </li>
          ))}
        </ul>
      </Group>
      <Group title={t("design.notice")}>
        <div className="flex flex-col gap-3">
          {tones.map((tone) => (
            <Notice key={tone} tone={tone}>
              {t(`design.notice.${tone}`)}
            </Notice>
          ))}
        </div>
      </Group>
    </>
  );
};

/** Both themes side by side, whatever the computer uses. */
export const DesignLab = () => {
  const { t } = useT();
  return (
    <>
      <h2 className="mt-0 mb-4 text-[length:var(--mr-text-large)] font-bold">
        {t("design.title")}
      </h2>
      <div className="grid gap-6 xl:grid-cols-2">
        {["light", "dark"].map((theme) => (
          <div
            key={theme}
            data-theme={theme}
            className="min-w-0 rounded-lg bg-[color:var(--mr-paper)] p-4 text-[color:var(--mr-ink)] md:p-8"
          >
            <Everything />
          </div>
        ))}
      </div>
    </>
  );
};
