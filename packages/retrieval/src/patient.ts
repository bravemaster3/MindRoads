import type { PageFetcher } from "@mindroads/host";

const TRIES = 3;
const LONGEST = 90;

/** The site is there and asks for a pause. Both page readers say it in these words. */
export const askedToWait = (reason: string) => /status (429|503)\b/.test(reason);

/**
 * Wikipedia is free for everybody because nobody takes too much. When a site asks for a pause,
 * this waits as long as it says. A very long pause is passed on, so that the learner hears of it.
 */
export const patient = (
  fetcher: PageFetcher,
  sleep = (seconds: number) => new Promise<void>((go) => setTimeout(go, seconds * 1000)),
): PageFetcher => ({
  async fetchPage(url, signal) {
    for (let tried = 1; ; tried += 1) {
      try {
        return await fetcher.fetchPage(url, signal);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        const seconds = Number(/wait (\d+)/.exec(reason)?.[1] ?? 5 * tried);
        if (!askedToWait(reason) || tried === TRIES || seconds > LONGEST) throw error;
        await sleep(seconds);
      }
    }
  },
});
