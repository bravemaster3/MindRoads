import type { PageFetcher } from "@mindroads/host";

/** Without a regular expression: the pattern comes from outside and could be made to run forever. */
const matches = (rule: string, path: string): boolean => {
  const whole = rule.endsWith("$");
  const [first = "", ...rest] = (whole ? rule.slice(0, -1) : rule).split("*");
  if (!path.startsWith(first)) return false;
  let at = first.length;
  for (const [i, part] of rest.entries()) {
    if (whole && i === rest.length - 1)
      return path.endsWith(part) && path.length - part.length >= at;
    const next = path.indexOf(part, at);
    if (next < 0) return false;
    at = next + part.length;
  }
  return !whole || at === path.length;
};

/** What a robots.txt file says to this program, or else to every program. The longest rule wins. */
export const mayRead = (robots: string, path: string): boolean => {
  const groups: { names: string[]; rules: { allow: boolean; rule: string }[] }[] = [];
  let naming = false;
  for (const raw of robots.split(/\r?\n/)) {
    const [, name = "", value = ""] = /^\s*([\w-]+)\s*:\s*([^#]*)/.exec(raw) ?? [];
    const key = name.toLowerCase();
    const text = value.trim();
    if (key === "user-agent") {
      if (!naming) groups.push({ names: [], rules: [] });
      naming = true;
      groups.at(-1)!.names.push(text.toLowerCase());
    } else if (key === "allow" || key === "disallow") {
      naming = false;
      if (text) groups.at(-1)?.rules.push({ allow: key === "allow", rule: text });
    }
  }
  const own = groups.filter((g) => g.names.includes("mindroadsapp"));
  const rules = (own.length ? own : groups.filter((g) => g.names.includes("*")))
    .flatMap((g) => g.rules)
    .filter((r) => matches(r.rule, path))
    .sort((a, b) => b.rule.length - a.rule.length || Number(b.allow) - Number(a.allow));
  return rules[0]?.allow ?? true;
};

/** Some authors say that their work is not for AI. That is respected, whatever the licence says. */
export const refusesAi = (html: string): boolean =>
  /<meta[^>]+name=["']?robots["']?[^>]+\bno(image)?ai\b/i.test(html) ||
  /\b(may|must|can|shall)\s*not\s+be\s+(used|ingested|scraped|included)\b[^.]{0,160}\b(large language models?|generative (AI|artificial intelligence)|LLMs?|AI (training|models?|systems?|offerings))\b/i.test(
    html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " "),
  );

/** A site can say in robots.txt that nothing on it may be given to a model. */
export const refusesModels = (robots: string): boolean =>
  /^\s*content-signal\s*:[^#\n]*\bai-input\s*=\s*no\b/im.test(robots);

/** What each site said, for as long as the app runs. */
const asked = new WeakMap<PageFetcher, Map<string, Promise<string>>>();

/** Reads a page only where its site allows it. Asks each site once. */
export const polite = (fetcher: PageFetcher): PageFetcher => {
  const rules = asked.get(fetcher) ?? new Map<string, Promise<string>>();
  asked.set(fetcher, rules);
  const ask = async (address: string) => {
    const { origin, pathname, search } = new URL(address);
    const robots =
      rules.get(origin) ??
      fetcher.fetchPage(`${origin}/robots.txt`).then(
        (page) => (/^text\/plain/i.test(page.contentType) ? page.body : ""),
        (error: unknown) => {
          // No file means no rules. A site in trouble is left alone, and asked again later.
          const reason = error instanceof Error ? error.message : String(error);
          if (!/status (429|5\d\d)/.test(reason)) return "";
          rules.delete(origin);
          return "User-agent: *\nDisallow: /";
        },
      );
    rules.set(origin, robots);
    const said = await robots;
    if (refusesModels(said) || !mayRead(said, pathname + search))
      throw new Error("the site does not allow it");
  };
  return {
    async fetchPage(address, signal) {
      await ask(address);
      const page = await fetcher.fetchPage(address, signal);
      if (refusesAi(page.body)) throw new Error("the page may not be used with AI");
      return page;
    },
    ...(fetcher.fetchFile
      ? {
          fetchFile: async (address: string, signal?: AbortSignal) => {
            await ask(address);
            return fetcher.fetchFile!(address, signal);
          },
        }
      : {}),
  };
};
