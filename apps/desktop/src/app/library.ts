import { readRoadmapFile, writeRoadmapFile, type Content, type Id } from "@mindroads/format";
import { useEffect, useState } from "react";
import { examples } from "../examples/index.ts";

/**
 * Roadmaps on this device: the ones that come with the app, and opened files. Files are stored as
 * they came and checked again each time, so a damaged store cannot bring in bad content. Roadmaps
 * that are made here live in the database of the core (maker.ts).
 */
export interface Entry {
  content: Content;
  own: boolean;
}

const open = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("mindroads", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("files");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("the store cannot be opened"));
  });
const files = async <T>(mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest<T>) => {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = act(db.transaction("files", mode).objectStore("files"));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error("the store cannot be used"));
    });
  } finally {
    db.close();
  }
};

let loaded: Promise<Entry[]> | null = null;
const loadAll = async (): Promise<Entry[]> => {
  const own = await files("readonly", (s) => s.getAll() as IDBRequest<Uint8Array[]>)
    .then((all) => Promise.allSettled(all.map((bytes) => readRoadmapFile(bytes))))
    .catch(() => []);
  const opened = own.flatMap((r) =>
    r.status === "fulfilled" ? [{ content: r.value.content, own: true }] : [],
  );
  const ids = new Set(opened.map((e) => e.content.roadmap.id));
  const bundled = await Promise.all(Object.values(examples).map((make) => make()));
  return [
    ...bundled.filter((c) => !ids.has(c.roadmap.id)).map((content) => ({ content, own: false })),
    ...opened,
  ];
};
export const library = () => (loaded ??= loadAll());

/** Reads the list again when `key` changes. */
export const useLibrary = (key: string): Entry[] | null => {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  useEffect(() => {
    let live = true;
    void library().then((all) => live && setEntries(all));
    return () => {
      live = false;
    };
  }, [key]);
  return entries;
};

/** Checks, stores and returns the roadmap. Throws RoadmapFileError. */
export const openFile = async (file: File): Promise<Content> => {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { content } = await readRoadmapFile(bytes);
  await files("readwrite", (s) => s.put(bytes, content.roadmap.id));
  loaded = null;
  return content;
};

export const saveFile = async (content: Content) => {
  const url = URL.createObjectURL(new Blob([await writeRoadmapFile(content)]));
  const link = document.createElement("a");
  link.href = url;
  const name = content.roadmap.title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
  link.download = `${name || "roadmap"}.mindroad`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};

export const stepsInOrder = ({ roadmap, steps }: Content) =>
  roadmap.stages.flatMap((s, stage) => s.stepIds.map((id: Id) => ({ step: steps[id]!, stage })));
