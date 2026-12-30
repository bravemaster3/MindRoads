import type { PageFetcher } from "@mindroads/host";

/**
 * Words in another language from Wiktionary and Wikipedia: free, without a key, and open to any web
 * page. They do not know the sentence, so whoever shows an answer says where it comes from.
 */
export interface DictionaryWord {
  /** What was found, as it stands in the text: the word, or an expression around it. */
  expression: string;
  /** The form in the dictionary, when that is another one. */
  base?: string;
  words: string[];
  /** The language of the words: the one that was asked for, or English when that has none. */
  language: string;
  source: "Wiktionary" | "Wikipedia";
  url: string;
}
export interface DictionaryAnswer {
  whole: DictionaryWord | null;
  /** The two halves of a long word that no dictionary has. They may not add up to its meaning. */
  parts: DictionaryWord[];
}

type Pages = Map<string, string>;
interface WikiPage {
  title?: unknown;
  missing?: boolean;
  pageprops?: object;
  langlinks?: { title?: unknown }[];
  revisions?: { slots?: { main?: { content?: unknown } } }[];
}
interface Answer {
  query?: {
    normalized?: { from: string; to: string }[];
    redirects?: { from: string; to: string }[];
    pages?: WikiPage[];
  };
}

/** Templates that hold a translation, in the Wiktionaries that use one. */
const TRANSLATION = "t|t\\+|tt|tt\\+|trad|trad\\+|trad-|ö|ö\\+|ö-|Ü|xlatio";
const MOST_TITLES = 50;
const MOST_WORDS = 3;
const LONGEST = 80;

/** What a reader sees of wiki text. Templates that only say something about the word go away. */
const plain = (wiki: string): string => {
  let text = wiki
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>/g, "")
    .replace(/<[^>]+>/g, "");
  for (let before = ""; before !== text;) {
    before = text;
    text = text
      .replace(/\{\{(?:l|m|link|mention)\|[^|{}]*\|([^|{}]+)(?:\|[^{}]*)?\}\}/g, "$1")
      .replace(/\{\{(?:lien|w)\|([^|{}]+)(?:\|[^{}]*)?\}\}/g, "$1")
      .replace(/\{\{[^{}]*\}\}/g, "");
  }
  return text
    .replace(/\[\[(?:[^\]|]*\|)?([^\]|]+)\]\]/g, "$1")
    .replace(/'{2,}/g, "")
    .replace(/\s+([,.;:])/g, "$1")
    .replace(/\s+/g, " ")
    .replace(/^[\s,;:]+|[\s.,;:]+$/g, "");
};

/** The part of a page that is about one language. */
export const sectionOf = (page: string, heading: RegExp): string => {
  const all = [...page.matchAll(/^==([^=].*?)==\s*$/gm)];
  const at = all.findIndex((m) => heading.test(m[1]!.trim()));
  return at < 0 ? "" : page.slice(all[at]!.index, all[at + 1]?.index);
};
/** "Pluriel défini de lunga" says which form it is, and not what it means. */
const FORM =
  /^(?:forme|pluriel|singulier|participe|présent|prétérit|passif|supin|génitif|impératif|infinitif|défini|indéfini|neutre|comparatif|superlatif)\b.*\bde\b/iu;
const senses = (section: string): string[] => {
  const found = [...section.matchAll(/^#\s*([^#*:\s].*)$/gm)]
    .map((m) => plain(m[1]!))
    .filter((x) => x.length > 0 && x.length <= LONGEST && !FORM.test(x));
  return [...new Set(found)].slice(0, MOST_WORDS);
};
/** "Lungorna" is a form of "lunga". */
export const baseIn = (section: string, code: string): string | null =>
  new RegExp(`\\{\\{[^{}|]* of\\|${code}\\|([^|{}]+)`).exec(section)?.[1]?.trim() ?? null;
export const translationsIn = (page: string, to: string): string[] => {
  const found = [
    ...page.matchAll(new RegExp(`\\{\\{(?:${TRANSLATION})\\|${to}\\|([^{}]+)\\}\\}`, "gu")),
  ].flatMap((m) =>
    // "médicament|m, ö+|fr|remède" and "traiter|tr=...": the word comes first.
    m[1]!.split("|").slice(0, 1),
  );
  return [...new Set(found.map(plain).filter((x) => x && x.length <= LONGEST))].slice(
    0,
    MOST_WORDS,
  );
};

const english = (code: string) =>
  new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
const escaped = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Languages that write two words as one. */
const COMPOUNDS = new Set("sv da no nb nn de nl fi is et hu".split(" "));
const SHORTEST_PART = 4;
/** Every way to cut a word in two. A joining s or hyphen belongs to neither half. */
export const cutsOf = (word: string): [string, string][] => {
  const cuts: [string, string][] = [];
  for (let at = SHORTEST_PART; at <= word.length - SHORTEST_PART; at += 1) {
    const [head, tail] = [word.slice(0, at), word.slice(at)];
    if (!/^\p{L}+$/u.test(tail)) continue;
    cuts.push([head.replace(/-$/, ""), tail]);
    if (/s$/.test(head) && head.length > SHORTEST_PART) cuts.push([head.slice(0, -1), tail]);
  }
  return cuts;
};

/**
 * `expressions` go from the longest to the word itself, which is the last one. Rejects only when
 * no source answered at all.
 */
export const lookUp = async (
  { expressions, from, to }: { expressions: readonly string[]; from: string; to: string },
  fetcher: PageFetcher,
): Promise<DictionaryAnswer> => {
  const [source, target] = [from, to].map((x) => new Intl.Locale(x).language) as [string, string];
  // They become the names of servers.
  if (![source, target].every((x) => /^[a-z]{2,3}$/.test(x)) || source === target)
    return { whole: null, parts: [] };
  let reached = 0;
  let failure: Error | null = null;
  const ask = async (site: string, titles: readonly string[], more: Record<string, string>) => {
    const asked = [...new Set(titles)];
    const result = new Map<string, WikiPage>();
    for (let i = 0; i < asked.length; i += MOST_TITLES) {
      const some = asked.slice(i, i + MOST_TITLES);
      const address = new URL(`https://${site}.org/w/api.php`);
      address.search = new URLSearchParams({
        action: "query",
        titles: some.join("|"),
        format: "json",
        formatversion: "2",
        origin: "*",
        ...more,
      }).toString();
      try {
        const { query } = JSON.parse((await fetcher.fetchPage(address.href)).body) as Answer;
        reached += 1;
        const pages = new Map((query?.pages ?? []).map((p) => [p.title, p]));
        const next = (list: { from: string; to: string }[] | undefined, title: string) =>
          list?.find((x) => x.from === title)?.to ?? title;
        for (const title of some) {
          const page = pages.get(next(query?.redirects, next(query?.normalized, title)));
          if (page && !page.missing) result.set(title, page);
        }
      } catch (error) {
        failure = error instanceof Error ? error : new Error(String(error));
      }
    }
    return result;
  };
  const wiktionary = async (server: string, titles: readonly string[]): Promise<Pages> => {
    const found = await ask(`${server}.wiktionary`, titles, {
      prop: "revisions",
      rvprop: "content",
      rvslots: "main",
    });
    return new Map(
      [...found].flatMap(([title, page]) => {
        const text = page.revisions?.[0]?.slots?.main?.content;
        return typeof text === "string" ? [[title, text]] : [];
      }),
    );
  };
  /** The names of the same article. A film may be called "Den stora", so short words are left out. */
  const wikipedia = async (titles: readonly string[]): Promise<Pages> => {
    const real = titles.filter((x) => x.split(" ").every((w) => w.length >= 4));
    if (!real.length) return new Map();
    const found = await ask(`${source}.wikipedia`, real, {
      prop: "langlinks|pageprops",
      ppprop: "disambiguation",
      lllang: target,
      lllimit: "max",
      redirects: "1",
    });
    return new Map(
      [...found].flatMap(([title, page]) => {
        const name = page.langlinks?.[0]?.title;
        return typeof name === "string" && !page.pageprops
          ? [[title, name.replace(/ \([^)]*\)$/, "")]]
          : [];
      }),
    );
  };

  const heading = new RegExp(`^${escaped(english(source))}$`, "i");
  const sources = async (titles: readonly string[]) => {
    const none: Promise<Pages> = Promise.resolve(new Map<string, string>());
    const [en, own, french, names] = await Promise.all([
      wiktionary("en", titles),
      // The English one is there already.
      source === "en" ? none : wiktionary(source, titles),
      target === "fr" ? wiktionary("fr", titles) : none,
      wikipedia(titles),
    ]);
    const inEnglish = (title: string) => sectionOf(en.get(title) ?? "", heading);
    const page = (server: string, title: string) =>
      `https://${server}.org/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`;
    return {
      known: (title: string) => inEnglish(title) !== "",
      baseOf: (title: string) => baseIn(inEnglish(title), source),
      find: (title: string): Omit<DictionaryWord, "expression"> | null => {
        const answer = (
          words: string[],
          server: string,
          language: string,
        ): Omit<DictionaryWord, "expression"> | null =>
          words.length
            ? {
                words,
                language,
                source: server.endsWith("wikipedia") ? "Wikipedia" : "Wiktionary",
                url: page(server, title),
              }
            : null;
        const name = names.get(title);
        // The title of an article has a capital, also when the word has none.
        const small = target !== "de" && title === title.toLowerCase();
        return (
          (target === "en" ? answer(senses(inEnglish(title)), "en.wiktionary", "en") : null) ??
          (source === "en"
            ? answer(translationsIn(en.get(title) ?? "", target), "en.wiktionary", target)
            : answer(
                translationsIn(own.get(title) ?? "", target),
                `${source}.wiktionary`,
                target,
              )) ??
          answer(
            senses(
              sectionOf(french.get(title) ?? "", new RegExp(`\\{\\{langue\\|${source}\\}\\}`)),
            ),
            "fr.wiktionary",
            "fr",
          ) ??
          (name
            ? answer(
                [small ? name[0]!.toLowerCase() + name.slice(1) : name],
                `${source}.wikipedia`,
                target,
              )
            : null)
        );
      },
      /** Better than nothing for somebody who reads some English. */
      inEnglish: (title: string): Omit<DictionaryWord, "expression"> | null => {
        const words = source === "en" || target === "en" ? [] : senses(inEnglish(title));
        return words.length
          ? { words, language: "en", source: "Wiktionary", url: page("en.wiktionary", title) }
          : null;
      },
    };
  };
  type Sources = Awaited<ReturnType<typeof sources>>;
  /** A sentence begins with a capital, and a dictionary does not. German nouns keep theirs. */
  const forms = (x: string) => [...new Set([x, x.toLowerCase()])];
  const first = <T>(titles: readonly string[], look: (title: string) => T | null): T | null => {
    for (const title of titles) {
      const found = look(title);
      if (found) return found;
    }
    return null;
  };
  /** The form of the dictionary for each expression that is another form. */
  const basesOf = (x: Sources, expression: string) =>
    forms(expression).flatMap((title) => x.baseOf(title) ?? []);

  const asked = expressions.flatMap(forms);
  const one = await sources(asked);
  const bases = [...new Set(expressions.flatMap((x) => basesOf(one, x)))];
  const two = bases.length ? await sources(bases) : null;
  const search = (
    expression: string,
    a: Sources,
    b: Sources | null,
    look: "find" | "inEnglish",
  ): DictionaryWord | null => {
    const direct = first(forms(expression), a[look]);
    if (direct) return { expression, ...direct };
    for (const base of b ? basesOf(a, expression) : []) {
      const found = b![look](base);
      if (found) return { expression, base, ...found };
    }
    return null;
  };
  const whole =
    first(expressions, (x) => search(x, one, two, "find")) ??
    first(expressions, (x) => search(x, one, two, "inEnglish"));
  let parts: DictionaryWord[] = [];
  const word = expressions.at(-1) ?? "";
  if (!whole && COMPOUNDS.has(source)) {
    const cuts = cutsOf(word.toLowerCase());
    // One question for all halves: only the page of the language says that something is a word.
    const known = await wiktionary("en", cuts.flat());
    const isWord = (x: string) => sectionOf(known.get(x) ?? "", heading) !== "";
    // Halves of about the same length are more often what the writer meant.
    const [cut] = cuts
      .filter((x) => x.every(isWord))
      .sort((a, b) => Math.min(...b.map((x) => x.length)) - Math.min(...a.map((x) => x.length)));
    if (cut) {
      const a = await sources(cut);
      const more = cut.flatMap((x) => basesOf(a, x));
      const b = more.length ? await sources(more) : null;
      parts = cut.flatMap((x) => search(x, a, b, "find") ?? search(x, a, b, "inEnglish") ?? []);
      if (parts.length < 2) parts = [];
    }
  }
  if (!reached) throw (failure as Error | null) ?? new Error("nothing was asked");
  return { whole, parts };
};
