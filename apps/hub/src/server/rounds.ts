/** Does something again and again, never twice at once. Gives back how to end it. */
export const every = (ms: number, work: () => Promise<unknown>): (() => Promise<unknown>) => {
  let running: Promise<unknown> | null = null;
  const timer = setInterval(() => {
    running ??= work()
      .catch((error: unknown) => console.error("later:", error))
      .finally(() => (running = null));
  }, ms);
  return () => {
    clearInterval(timer);
    return running ?? Promise.resolve();
  };
};
