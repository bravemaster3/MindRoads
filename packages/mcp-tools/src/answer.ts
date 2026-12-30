/** What a tool gives back. */
export const say = (value: unknown) => ({
  content: [
    { type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value) },
  ],
});
export const problem = (text: string) => ({ ...say(text), isError: true });
export type Log = (tool: string, detail: string) => void;

/** Assistants cut what is longer. */
const PART = 30_000;
export const partOf = (text: string, part: number) => ({
  part,
  parts: Math.ceil(text.length / PART),
  text: text.slice((part - 1) * PART, part * PART),
});
