import type { Content } from "@mindroads/format";
import { Stations } from "@mindroads/ui";
import { doneCount, useProgress } from "./progress.ts";

/** The road itself as the picture: one station per step, filled as far as the learner came. */
export const RoadArt = ({ content }: { content: Content }) => (
  <Stations
    id={content.roadmap.id}
    count={Object.keys(content.steps).length}
    done={doneCount(content, useProgress())}
  />
);
