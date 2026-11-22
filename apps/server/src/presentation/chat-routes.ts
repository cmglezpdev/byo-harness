import {
  createAgentUIStream, createUIMessageStream,
  createUIMessageStreamResponse, createIdGenerator,
  type FinishReason, type ToolLoopAgent, type ToolSet,
  UI_MESSAGE_STREAM_HEADERS
} from "ai";
import { Hono } from "hono";
import { z } from "zod";
import type { ChatAgent } from "../application/chat-agent.ts";
import { titleTranscript, type generateChatTitle } from "../application/chat-title.ts";
import { applyChatAction, chatActionSchema } from "../application/chat-turn.ts";
import { MAX_CHAT_TITLE_LENGTH, toChatTitle, type ChatRepository } from "../domain/chat.ts";
import { EFFORTS, findModel, MODELS } from "../domain/models.ts";
import { PERMISSION_MODES } from "../domain/permissions.ts";
import { summarizeUsage, summarizeTurnUsage, type TurnUsage } from "../domain/usage.ts";
import { ChatRuns } from "../application/chat-runs.ts";

// The web client sends the chat id, the per-request settings, and one action (see chat-turn.ts).
const chatRequestSchema = z
  .object({
    chatId: z.string().min(1),
    model: z.string(),
    effort: z.enum(EFFORTS),
    permissionMode: z.enum(PERMISSION_MODES),
  })
  .and(chatActionSchema);

const chatUpdateSchema = z.strictObject({
  title: z.string().trim().min(1).max(MAX_CHAT_TITLE_LENGTH).optional(),
  archived: z.boolean().optional(),
}).refine(({ title, archived }) => title !== undefined || archived !== undefined, {
  message: "Provide a title or an archived state.",
});

// Without it the first assistant message has no id on the server, and it couldn't be updated later.
const generateMessageId = createIdGenerator({ prefix: "msg", size: 16 });

export function chatRoutes<TOOLS extends ToolSet>(
  agent: ToolLoopAgent<Parameters<ChatAgent["stream"]>[0]["options"], TOOLS>,
  chats: ChatRepository,
  generateTitle: typeof generateChatTitle,
  runs = new ChatRuns(),
) {
  return new Hono()
    .get("/models", (c) => c.json(MODELS))
    .get("/chats", async (c) => c.json(await chats.listChats()))
    .patch("/chats/:chatId", async (c) => {
      const parsed = chatUpdateSchema.safeParse(await c.req.json().catch(() => undefined));
      if (!parsed.success) return c.json({ error: parsed.error.issues.map((issue) => issue.message).join(" ") }, 400);

      const chatId = c.req.param("chatId");
      const chat = await chats.updateChat(chatId, parsed.data);
      if (!chat) return c.json({ error: `Unknown chat: ${chatId}` }, 404);
      return c.json(chat);
    })
    .post("/chats/:chatId/title/regenerate", async (c) => {
      const chatId = c.req.param("chatId");
      const chat = await chats.getChat(chatId);
      if (!chat) return c.json({ error: `Unknown chat: ${chatId}` }, 404);

      const transcript = titleTranscript(await chats.loadMessages(chatId));
      if (!transcript) return c.json({ error: "This chat has no conversation text." }, 409);

      let title: string;
      try {
        title = await generateTitle({ transcript, abortSignal: c.req.raw.signal });
      } catch (error) {
        if (!c.req.raw.signal.aborted) console.error(`Couldn't regenerate the title of chat ${chatId}:`, error);
        return c.json({ error: "Couldn't regenerate the chat title." }, 502);
      }
      const updated = await chats.setTitleIfUnchanged(chatId, { from: chat.title, to: title });
      if (updated) return c.json(updated);
      if (!(await chats.getChat(chatId))) return c.json({ error: `Unknown chat: ${chatId}` }, 404);
      return c.json({ error: "The chat title changed while regenerating." }, 409);
    })
    .get("/chats/:chatId/messages", async (c) => {
      const chatId = c.req.param("chatId");
      if (!(await chats.getChat(chatId))) return c.json({ error: `Unknown chat: ${chatId}` }, 404);
      return c.json(await chats.loadMessages(chatId));
    })
    .get("/chat/:chatId/stream", async (c) => {
      const run = runs.get(c.req.param("chatId"));
      if (!run) return c.body(null, 204); // nothing running: the client falls back to the saved history
      return new Response(run.subscribe().pipeThrough(new TextEncoderStream()), {
        headers: UI_MESSAGE_STREAM_HEADERS
      })
    })
    .post("/chat/:chatId/stop", async (c) => {
      runs.get(c.req.param("chatId"))?.abort.abort();
      return c.json({ ok: true });
    })
    .post("/chat", async (c) => {
      const parsed = chatRequestSchema.safeParse(await c.req.json());
      if (!parsed.success) return c.json({ error: parsed.error.message }, 400);

      const { chatId, effort, permissionMode, model: modelId, ...action } = parsed.data;
      const model = findModel(modelId);
      if (!model) return c.json({ error: `Unknown model: ${modelId}` }, 400);
      if (!model.efforts.includes(effort)) {
        return c.json({ error: `${model.label} doesn't support effort "${effort}"` }, 400);
      }

      // A chat you come back to starts as "ready" until the resume answers; don't allow a second run.
      if (runs.get(chatId)) return c.json({ error: "This chat is already generating a response." }, 409);

      // Only a user message may start a chat; approvals answer something already stored.
      const chat = await chats.getChat(chatId);
      if (!chat && action.type === "tool-approvals") return c.json({ error: `Unknown chat: ${chatId}` }, 404);

      const turn = applyChatAction(chat ? await chats.loadMessages(chatId) : [], action);
      if (!turn.ok) return c.json({ error: turn.error }, turn.status);
      const newChat = !chat && action.type === "user-message"
        ? await chats.createChat({ id: chatId, title: toChatTitle(action.message.parts.map((part) => part.text).join(" ")) })
        : undefined;
      // Saved before the model runs, so a failed or aborted stream doesn't lose what the user did.
      await chats.saveMessages(chatId, [turn.changed]);

      const run = runs.start(chatId);
      const steps: { finishReason: FinishReason; usage: TurnUsage }[] = [];
      const stream = createUIMessageStream({
        onError: (error) => (error instanceof Error ? error.message : String(error)),
        execute: async ({ writer }) => {
          // merge starts consuming the agent immediately; the title can finish in either order.
          writer.merge(await createAgentUIStream({
            agent,
            uiMessages: turn.messages,
            options: { model: model.id, effort, permissionMode },
            abortSignal: run.abort.signal,
            generateMessageId,
            // Attached to the assistant message: which model answered, and what the turn cost.
            messageMetadata: ({ part }) => {
              if (part.type === "start") return { model: model.id, effort };
              if (part.type === "finish-step") {
                steps.push({
                  finishReason: part.finishReason,
                  usage: summarizeUsage(part.usage, model.price, part.providerMetadata),
                });
                // useChat consumes finish-step without storing it in message.parts.
                return { stepUsage: [...steps] };
              }
              if (part.type === "finish") {
                return { usage: summarizeTurnUsage(part.totalUsage, model.price, steps.map((step) => step.usage)) };
              }
              return undefined;
            },
            // Local app: show the real error in the UI instead of the generic "An error occurred."
            onError: (error) => (error instanceof Error ? error.message : String(error)),
            // Runs once per request, also when the stream pauses for approvals or is stopped. After an
            // approval, responseMessage is the same assistant message continued, so this updates it in place.
            onEnd: async ({ responseMessage }) => {
              if (responseMessage.parts.length === 0) return;
              try {
                await chats.saveMessages(chatId, [responseMessage]);
              } catch (error) {
                console.error(`Couldn't save the response of chat ${chatId}:`, error);
              }
            },
          }));

          if (newChat && action.type === "user-message") {
            try {
              const title = await generateTitle({
                transcript: titleTranscript([turn.changed]),
                abortSignal: run.abort.signal,
              });
              if (await chats.setTitleIfUnchanged(chatId, { from: newChat.title, to: title })) {
                writer.write({ type: "data-chat-title", data: { chatId, title }, transient: true });
              }
            } catch (error) {
              if (!run.abort.signal.aborted) console.error(`Couldn't generate the title of chat ${chatId}:`, error);
            }
          }
        },
      });
      return createUIMessageStreamResponse({
        stream,
        async consumeSseStream({ stream }) {
          void run
            .consume(stream)
            .catch((error) => { console.error(`Run of chat ${chatId} failed:`, error); })
            .finally(() => runs.end(chatId, run));
        },
      });
    })
    .delete("/chat/:chatId", async (c) => {
      const chatId = c.req.param("chatId");
      if (!(await chats.getChat(chatId))) return c.json({ error: `Unknown chat: ${chatId}` }, 404);
      await chats.deleteChat(chatId);
      runs.get(chatId)?.abort.abort();
      return c.json({ success: true });
    });
}
