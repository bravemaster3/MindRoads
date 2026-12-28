import { z } from "zod";
import { REVIEW_VERSION, reviewDraft, reviewMessages } from "./check.prompt.ts";
import { languageName } from "./own-language.ts";
import { mendCode } from "./python.ts";
import { GaveUp, insist, reading, type Services } from "./run.ts";
import { jsonSchemaOf, withoutFence } from "./step-draft.ts";
import { CONVERT_VERSION, convertMessages } from "./translate.prompt.ts";

export interface Snippet {
  language: string;
  source: string;
}
export interface Converted {
  /** Empty when the other language cannot do this. */
  source: string;
  note: string;
  prompts: string[];
}

const Draft = z.strictObject({
  fits: z.enum(["yes", "no"]),
  code: z.string().max(4000),
  note: z.string().max(300),
});

/**
 * The same snippet in another programming language. Like every snippet it is looked at twice and
 * never run. Null when the model did not manage.
 */
export const convertSnippet = async (
  job: {
    snippet: Snippet;
    /** As people write them: "C#", not "csharp". */
    from: string;
    to: string;
    toKey: string;
    shows: string;
    about: string;
    /** BCP 47, of the note. */
    language: string;
  },
  services: Services,
): Promise<Converted | null> => {
  try {
    const { fits, code, note } = await insist(
      services,
      convertMessages({
        ...job,
        source: job.snippet.source,
        language: languageName(job.language),
      }),
      jsonSchemaOf(Draft),
      3500,
      reading(Draft, (x) => {
        if (x.fits === "no") return x.note.trim() ? [] : ["note must say why"];
        if (!x.code.trim()) return ["code is empty"];
        return withoutFence(x.code).trim() === job.snippet.source.trim()
          ? [`code is still in ${job.from}`]
          : [];
      }),
    );
    if (fits === "no") return { source: "", note, prompts: [CONVERT_VERSION] };
    const source = withoutFence(code);
    const shape = reviewDraft(1);
    const mended = await insist(
      services,
      reviewMessages([{ language: job.toKey, source, shows: job.shows }], []),
      jsonSchemaOf(shape),
      4000,
      reading(shape),
    ).then(
      (x) => {
        const { wrong, code: better } = x["n1"]!;
        const next = withoutFence(better);
        return wrong.trim() && next.length > source.length * 0.3 ? next : source;
      },
      (error: unknown) => {
        if (error instanceof GaveUp) return source;
        throw error;
      },
    );
    return {
      source: mendCode(job.toKey, mended),
      note,
      prompts: [CONVERT_VERSION, REVIEW_VERSION],
    };
  } catch (error) {
    if (error instanceof GaveUp) return null;
    throw error;
  }
};
