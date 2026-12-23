import { describe, expect, it } from "vitest";
import { generateJson } from "./index.ts";

const replay = (events: object[]) => ({
  chat: (_: unknown, onEvent: (json: string) => void) => {
    for (const e of events) onEvent(JSON.stringify(e));
    return Promise.resolve();
  },
});
const request = { messages: [], schema: {}, maxTokens: 10 };
const delta = (content: string, finish_reason: string | null = null) => ({
  choices: [{ delta: { content }, finish_reason }],
});

describe("generateJson", () => {
  it("joins the pieces", async () => {
    const result = await generateJson(replay([delta('{"a"'), delta(":1}", "stop")]), request);
    expect(result.value).toEqual({ a: 1 });
  });
  it("refuses an answer that was cut off", () =>
    expect(generateJson(replay([delta("{}", "length")]), request)).rejects.toThrow(
      /stopped early/,
    ));
  it("passes on an error from the model", () =>
    expect(
      generateJson(replay([{ error: { message: "out of memory" } }]), request),
    ).rejects.toThrow("out of memory"));
});
