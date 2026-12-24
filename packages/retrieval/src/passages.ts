/** Finds the parts of the collected pages that fit a goal. Plain word statistics (BM25), no model. */
export interface Page {
  sourceId: string;
  title: string;
  text: string;
}
export interface Chunk {
  sourceId: string;
  title: string;
  text: string;
}

const CHUNK = 900;
/** Whole lines, joined until they are worth reading. A quote never spans two chunks. */
export const chunksOf = ({ sourceId, title, text }: Page): Chunk[] => {
  const chunks: Chunk[] = [];
  let current = "";
  const flush = () => {
    // Captions, menus and single words are not worth a place in a small context.
    if (current.length >= 120) chunks.push({ sourceId, title, text: current.trim() });
    current = "";
  };
  for (const line of text.split("\n")) {
    // A very long line is cut between sentences.
    const parts =
      line.length > CHUNK * 1.5 ? (line.match(/[^.!?。]+[.!?。]*\s*/gu) ?? [line]) : [`${line}\n`];
    for (const part of parts) {
      if (current && current.length + part.length > CHUNK) flush();
      current += part.slice(0, CHUNK * 2);
    }
  }
  flush();
  return chunks;
};

export const wordsOf = (text: string): string[] => {
  const words: string[] = [];
  for (const part of new Intl.Segmenter("und", { granularity: "word" }).segment(
    text.normalize("NFKC").toLowerCase(),
  ))
    // One letter says little, except in scripts where it is a word.
    if (part.isWordLike && (part.segment.length > 1 || /[^\p{Script=Latin}]/u.test(part.segment)))
      words.push(part.segment.replace(/(?<=\p{Script=Latin}{4})s$/u, ""));
  return words;
};

/** The best chunks first. At most `perSource` from one page, so that no single page decides. */
export const rank = (
  query: string,
  chunks: readonly Chunk[],
  limit: number,
  perSource = 2,
): Chunk[] => {
  const wanted = [...new Set(wordsOf(query))];
  const documents = chunks.map((c) => wordsOf(`${c.title} ${c.text}`));
  const average = documents.reduce((n, d) => n + d.length, 0) / Math.max(1, documents.length);
  const counts = documents.map((d) => {
    const count = new Map<string, number>();
    for (const word of d) count.set(word, (count.get(word) ?? 0) + 1);
    return count;
  });
  const weight = new Map(
    wanted.map((word) => {
      const having = counts.filter((c) => c.has(word)).length;
      return [word, Math.log(1 + (documents.length - having + 0.5) / (having + 0.5))] as const;
    }),
  );
  const scored = chunks.map((chunk, i) => {
    let score = 0;
    for (const word of wanted) {
      const n = counts[i]!.get(word) ?? 0;
      score +=
        (weight.get(word)! * n * 2.2) /
        (n + 1.2 * (0.25 + (0.75 * documents[i]!.length) / average));
    }
    return { chunk, score };
  });
  const used = new Map<string, number>();
  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .filter(({ chunk }) => {
      const n = used.get(chunk.sourceId) ?? 0;
      used.set(chunk.sourceId, n + 1);
      return n < perSource;
    })
    .slice(0, limit)
    .map((s) => s.chunk);
};
