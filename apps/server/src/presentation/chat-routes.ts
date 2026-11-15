import { createAgentUIStreamResponse } from "ai";
import { Hono } from "hono";
import type { ChatAgent } from "../application/chat-agent.ts";

// useChat posts { id, messages, trigger, messageId } and reads a UI message stream back.
// Nothing is stored: the client sends the whole history on every request.
export function chatRoutes(agent: ChatAgent) {
  return new Hono().post("/chat", async (c) => {
    const { messages } = await c.req.json<{ messages: unknown[] }>();
    return createAgentUIStreamResponse({
      agent,
      uiMessages: messages,
      abortSignal: c.req.raw.signal,
      // Local app: show the real error in the UI instead of the generic "An error occurred."
      onError: (error) => (error instanceof Error ? error.message : String(error)),
    });
  });
}
