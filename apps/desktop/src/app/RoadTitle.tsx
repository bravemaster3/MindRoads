import { renameRoadmap, type Project } from "@mindroads/engine";
import { Button } from "@mindroads/ui";
import { useState, type HTMLAttributes } from "react";
import { useT } from "../i18n.tsx";
import { edit } from "./maker.ts";

/** The name of a roadmap, which the learner can change. */
export const RoadTitle = ({
  title,
  project,
  spoken,
}: {
  /** As it is read, which can be in another language. */
  title: string;
  /** Not translated. Without it, or before it has a name, the title stays as it is. */
  project: Project | undefined;
  spoken: HTMLAttributes<HTMLElement>;
}) => {
  const { t } = useT();
  const [words, setWords] = useState<string | null>(null);
  const own = project?.scope?.title;
  if (project && own !== undefined && words !== null)
    return (
      <form
        className="mr-rename"
        onSubmit={(e) => {
          e.preventDefault();
          void edit(project.id, (p) => renameRoadmap(p, words)).then(() => setWords(null));
        }}
      >
        <label className="mr-field">
          {t("road.name")}
          <textarea
            autoFocus
            required
            rows={2}
            maxLength={160}
            value={words}
            onChange={(e) => setWords(e.target.value.replace(/\n/g, " "))}
            onKeyDown={(e) => {
              if (e.key === "Escape") setWords(null);
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }}
          />
        </label>
        <div className="mr-sheet-actions">
          <Button type="submit" disabled={!words.trim()}>
            {t("make.rename")}
          </Button>
          <Button onClick={() => setWords(null)}>{t("road.nameKeep")}</Button>
        </div>
      </form>
    );
  return (
    <>
      <h1 className="mr-display" {...spoken}>
        {title}
      </h1>
      {own !== undefined && (
        <button type="button" className="mr-renamer" onClick={() => setWords(own)}>
          {t("road.rename")}
        </button>
      )}
    </>
  );
};
