/** "18, 40 and 51-53": the numbers of lessons. Null when nothing is typed, which means all. */
export const numbersIn = (text: string, most: number): number[] | null => {
  if (!text.trim()) return null;
  const all = [...text.matchAll(/(\d{1,3})(?:\s*[-\u2013]\s*(\d{1,3}))?/g)].flatMap(([, a, b]) => {
    const [from, to] = [Number(a), Math.min(Number(b ?? a), most)];
    return Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);
  });
  return [...new Set(all)].filter((n) => n >= 1 && n <= most).sort((x, y) => x - y);
};
