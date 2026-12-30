const HOUR = 3_600_000;
/** For what is open to everybody. Each address may do it only so often in an hour. */
export const perHour = (most: number) => {
  const seen = new Map<string, number[]>();
  return (visitor: string): boolean => {
    const now = Date.now();
    for (const [key, times] of seen) if (times.every((x) => now - x > HOUR)) seen.delete(key);
    const recent = (seen.get(visitor) ?? []).filter((x) => now - x < HOUR);
    if (recent.length >= most) return false;
    seen.set(visitor, [...recent, now]);
    return true;
  };
};
