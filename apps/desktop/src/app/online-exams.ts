import { codeOf } from "@mindroads/engine";
import {
  ExamQuestion,
  Exams,
  hashOf,
  pictureName,
  writeExams,
  type ExamPictures,
  type Id,
} from "@mindroads/format";
import { useEffect } from "react";
import { hubLink } from "../host.ts";
import { hubNow, noteProblem, noteWell, sentNow, useAccount } from "./account.ts";
import type { Entry } from "./library.ts";
import { projectNow, useMaker } from "./maker.ts";
import { papersWithPictures, usePaperStore, type OwnPaper } from "./papers.ts";
import { sortingsNow, useSortings } from "./sortings.ts";

/**
 * Old exams follow their roadmap online. This file must never import what the learner answered, such
 * as exams.ts (hard rule 3).
 */
const SENT = "mindroads.hub.exams";
const sent = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(SENT) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
};

/** Pictures are kept as addresses that hold them. Working out their names takes a moment. */
const named = new WeakMap<readonly string[], Promise<[string, Uint8Array<ArrayBuffer>][]>>();
const picturesIn = (images: readonly string[]) => {
  const known =
    named.get(images) ??
    Promise.all(
      images
        .filter((x) => x.startsWith("data:image/jpeg;base64,"))
        .map(async (x): Promise<[string, Uint8Array<ArrayBuffer>]> => {
          const bytes = Uint8Array.from(atob(x.slice(x.indexOf(",") + 1)), (c) => c.charCodeAt(0));
          return [await pictureName(bytes), bytes];
        }),
    );
  named.set(images, known);
  return known;
};

export const examsFor = async (roadmap: Id, papers: readonly OwnPaper[]) => {
  const pictures: ExamPictures = new Map();
  const sorting = sortingsNow()[roadmap];
  const list: Exams["papers"] = [];
  for (const p of papers) {
    const questions: ExamQuestion[] = [];
    for (const q of p.questions) {
      const found = q.images ? await picturesIn(q.images) : [];
      const home = sorting?.homes[codeOf(q)];
      const area = p.areas[q.at];
      const made = ExamQuestion.safeParse({
        at: q.at,
        text: q.text,
        options: q.options,
        right: q.right,
        opens: q.opens,
        picture: Boolean(q.picture),
        ...(found.length ? { images: found.map(([name]) => name) } : {}),
        ...(area ? { area: area.slice(0, 300) } : {}),
        ...(home?.lessons.length ? { lessons: home.lessons } : {}),
        ...(home?.doubt ? { doubt: home.doubt } : {}),
      });
      if (!made.success) continue;
      questions.push(made.data);
      for (const [name, bytes] of found) pictures.set(name, bytes);
    }
    if (questions.length === 0) continue;
    // A file of this computer has no address.
    const url = p.url && /^https?:/.test(p.url) ? { url: p.url } : {};
    list.push({ id: p.id, title: p.title.slice(0, 300) || "?", ...url, questions });
  }
  const exams: Exams = {
    format: "mindroad-exams",
    formatVersion: 1,
    roadmap,
    ...(sorting?.by ? { sortedBy: sorting.by } : {}),
    papers: list,
  };
  return { exams, pictures };
};

const QUIET = 10_000;
let busy = false;
const sendAll = async (roads: readonly Id[], stopped: () => boolean) => {
  if (busy) return;
  busy = true;
  try {
    for (const id of roads) {
      if (stopped()) return;
      const known = sent()[id];
      const papers = await papersWithPictures(id, projectNow(id)?.materials);
      if (papers.length === 0 && !known) continue;
      const { exams, pictures } = await examsFor(id, papers);
      const print = `${hubNow()} ${await hashOf(exams)}`;
      if (print === known) continue;
      try {
        await hubLink.exams(hubNow(), writeExams(exams, pictures));
        localStorage.setItem(SENT, JSON.stringify({ ...sent(), [id]: print }));
        noteWell();
      } catch (error) {
        noteProblem(error);
      }
    }
  } finally {
    busy = false;
  }
};

/** After their roadmap, and not while questions are being sorted or pictures are still coming. */
export const useExamsOnline = (entries: readonly Entry[] | null) => {
  const { person, online, keeping, round } = useAccount();
  const store = usePaperStore();
  const sortings = useSortings();
  const { running } = useMaker();
  const on = Boolean(person) && online === true && !keeping && store.fetching === 0;
  useEffect(() => {
    if (!on || !entries) return;
    let gone = false;
    const wait = setTimeout(() => {
      const there = sentNow();
      const roads = entries
        .filter((e) => e.own)
        .map((e) => e.content.roadmap.id)
        .filter((id) => there[id] && !sortings[id]?.open);
      void sendAll(roads, () => gone);
    }, QUIET);
    return () => {
      gone = true;
      clearTimeout(wait);
    };
  }, [on, entries, sortings, store.added, store.pictures, running, round]);
};
