import { lookUp, type DictionaryAnswer } from "@mindroads/retrieval";
import { documents, pageFetcher } from "../host.ts";

/** What the dictionaries said, kept on this computer, so that nobody is asked twice. */
interface Kept {
  from: string;
  to: string;
  found: Record<string, DictionaryAnswer>;
}
const KIND = "dictionary";
const MOST = 1000;
let books: Promise<Map<string, Kept>> | null = null;
const load = async () => {
  const map = new Map<string, Kept>();
  for (const text of await documents.list(KIND).catch(() => []))
    try {
      const kept = JSON.parse(text) as Kept;
      map.set(`${kept.from} ${kept.to}`, kept);
    } catch {
      // Then the words are looked up again.
    }
  return map;
};

const asking = new Map<string, Promise<DictionaryAnswer>>();
export const inDictionaries = (
  expressions: readonly string[],
  from: string,
  to: string,
): Promise<DictionaryAnswer> => {
  const words = expressions.join("|");
  const key = `${from} ${to}\n${words}`;
  const look = async () => {
    const all = await (books ??= load());
    const known = all.get(`${from} ${to}`)?.found[words];
    if (known) return known;
    const answer = await lookUp({ expressions, from, to }, pageFetcher);
    const before = Object.entries(all.get(`${from} ${to}`)?.found ?? {});
    const kept = {
      from,
      to,
      found: Object.fromEntries([...before.slice(1 - MOST), [words, answer]]),
    };
    all.set(`${from} ${to}`, kept);
    await documents.put(KIND, `${from} ${to}`, JSON.stringify(kept)).catch(() => undefined);
    return answer;
  };
  const running = asking.get(key) ?? look().finally(() => asking.delete(key));
  asking.set(key, running);
  return running;
};
