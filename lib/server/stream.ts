import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { errorMessage, extraParams, getClient, MODEL, notConfigured } from "./ai";

type Params = {
  system: string;
  messages: Anthropic.Beta.Messages.BetaMessageParam[];
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
};

/** Streams plain text to the browser. Errors after the stream starts are sent as a trailing [[ERROR:…]] marker. */
export function streamText({ system, messages, effort = "medium", maxTokens = 12000 }: Params): Response {
  const client = getClient();
  if (!client) return notConfigured();
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        const stream = client.beta.messages.stream({
          model: MODEL,
          max_tokens: maxTokens,
          system,
          messages,
          output_config: { effort },
          ...extraParams(),
        });
        stream.on("text", (delta) => controller.enqueue(enc.encode(delta)));
        const final = await stream.finalMessage();
        if (final.stop_reason === "refusal") {
          controller.enqueue(enc.encode("\n\n[[ERROR:AI đã từ chối trả lời yêu cầu này. Hãy diễn đạt lại câu hỏi.]]"));
        } else if (final.stop_reason === "max_tokens") {
          controller.enqueue(enc.encode("\n\n> [!NOTE] Câu trả lời đã đạt giới hạn độ dài. Hãy hỏi “tiếp tục” để xem phần còn lại."));
        }
      } catch (e) {
        controller.enqueue(enc.encode(`\n\n[[ERROR:${errorMessage(e).message}]]`));
      } finally {
        controller.close();
      }
    },
  });
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
