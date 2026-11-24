import { createUIMessageStreamResponse, UI_MESSAGE_STREAM_HEADERS } from "ai";
import { Hono, type ErrorHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ChatService } from "../application/chat-service.ts";
import type { ChatTurns } from "../application/chat-turns.ts";
import { AppError } from "../domain/errors.ts";
import { MODELS } from "../domain/models.ts";
import { chatUpdateSchema, jsonBody, turnRequestSchema } from "./schemas.ts";

const STATUS = { invalid: 400, "not-found": 404, conflict: 409, unavailable: 502 } as const;

const handleError: ErrorHandler = (error, c) => {
  if (error instanceof AppError) return c.json({ error: error.message }, STATUS[error.kind]);
  if (error instanceof HTTPException) return c.json({ error: error.message }, error.status);
  console.error(error);
  return c.json({ error: "Internal server error." }, 500);
};

export function chatRoutes({ chats, turns }: { chats: ChatService; turns: ChatTurns }) {
  return new Hono()
    .onError(handleError)
    .get("/models", (c) => c.json(MODELS))
    .get("/chats", async (c) => c.json(await chats.list()))
    .patch("/chats/:chatId", jsonBody(chatUpdateSchema), async (c) =>
      c.json(await chats.update(c.req.param("chatId"), c.req.valid("json"))))
    .post("/chats/:chatId/title/regenerate", async (c) =>
      c.json(await chats.regenerateTitle(c.req.param("chatId"), c.req.raw.signal)))
    .get("/chats/:chatId/messages", async (c) => c.json(await chats.messages(c.req.param("chatId"))))
    .delete("/chat/:chatId", async (c) => {
      await chats.remove(c.req.param("chatId"));
      return c.json({ success: true });
    })
    .post("/chat", jsonBody(turnRequestSchema), async (c) => {
      const { stream, run } = await turns.start(c.req.valid("json"));
      return createUIMessageStreamResponse({ stream, consumeSseStream: ({ stream }) => run.record(stream) });
    })
    .get("/chat/:chatId/stream", (c) => {
      const stream = turns.follow(c.req.param("chatId"));
      if (!stream) return c.body(null, 204);
      return new Response(stream.pipeThrough(new TextEncoderStream()), { headers: UI_MESSAGE_STREAM_HEADERS });
    })
    .post("/chat/:chatId/stop", (c) => {
      turns.stop(c.req.param("chatId"));
      return c.json({ ok: true });
    });
}
