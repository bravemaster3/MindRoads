import { UnusableAnswerError, type ModelProcess } from "@mindroads/host";

export * from "./suggest.ts";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}
export interface JsonRequest {
  messages: ChatMessage[];
  schema: object;
  maxTokens: number;
  seed?: number;
}
export interface JsonResult {
  value: unknown;
  text: string;
  finish: string;
  timings: {
    firstTokenMs: number;
    totalMs: number;
    promptTokens?: number;
    promptPerSecond?: number;
    outputTokens?: number;
    outputPerSecond?: number;
  };
}

interface StreamEvent {
  error?: { message?: string };
  choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[];
  timings?: {
    prompt_n: number;
    prompt_per_second: number;
    predicted_n: number;
    predicted_per_second: number;
  };
}

/** Asks llama-server for JSON. The schema becomes a grammar, so the shape is forced. */
export const generateJson = async (
  model: Pick<ModelProcess, "chat">,
  request: JsonRequest,
  onText?: (soFar: string) => void,
): Promise<JsonResult> => {
  const started = performance.now();
  let firstTokenMs = 0;
  let text = "";
  let finish = "none";
  let measured: StreamEvent["timings"];
  await model.chat(
    {
      messages: request.messages,
      max_tokens: request.maxTokens,
      temperature: 0.4,
      seed: request.seed ?? 1,
      stream: true,
      response_format: {
        type: "json_schema",
        json_schema: { name: "out", schema: request.schema },
      },
      chat_template_kwargs: { enable_thinking: false },
      // Gemma 4 E2B thinks all the same, unseen, for four times as long as the answer takes.
      thinking_budget_tokens: 0,
    },
    (json) => {
      const event = JSON.parse(json) as StreamEvent;
      if (event.error) throw new Error(event.error.message ?? "the model reported an error");
      const choice = event.choices?.[0];
      if (choice?.delta?.content) {
        firstTokenMs ||= performance.now() - started;
        text += choice.delta.content;
        onText?.(text);
      }
      if (choice?.finish_reason) finish = choice.finish_reason;
      if (event.timings) measured = event.timings;
    },
  );
  if (finish === "length")
    throw new UnusableAnswerError(`the answer was cut off after ${text.length} characters`);
  // Anything else means that the model program went away in the middle.
  if (finish !== "stop") throw new Error(`the model stopped early (${finish})`);
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new UnusableAnswerError("the answer was not valid JSON");
  }
  return {
    value,
    text,
    finish,
    timings: {
      firstTokenMs,
      totalMs: performance.now() - started,
      ...(measured
        ? {
            promptTokens: measured.prompt_n,
            promptPerSecond: measured.prompt_per_second,
            outputTokens: measured.predicted_n,
            outputPerSecond: measured.predicted_per_second,
          }
        : {}),
    },
  };
};
