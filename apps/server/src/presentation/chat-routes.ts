import { createAgentUIStreamResponse, type FinishReason, type ToolLoopAgent, type ToolSet } from "ai";
import { Hono } from "hono";
import { z } from "zod";
import type { ChatAgent } from "../application/chat-agent.ts";
import { EFFORTS, findModel, MODELS } from "../domain/models.ts";
import { PERMISSION_MODES } from "../domain/permissions.ts";
import { summarizeUsage, summarizeTurnUsage, type TurnUsage } from "../domain/usage.ts";

// useChat sends { id, messages, trigger, messageId } plus whatever the client puts in `body`.
const chatRequestSchema = z.object({
  messages: z.array(z.unknown()),
  model: z.string(),
  effort: z.enum(EFFORTS),
  permissionMode: z.enum(PERMISSION_MODES),
});

export function chatRoutes<TOOLS extends ToolSet>(
  agent: ToolLoopAgent<Parameters<ChatAgent["stream"]>[0]["options"], TOOLS>,
) {
  return new Hono()
    .get("/models", (c) => c.json(MODELS))
    .post("/chat", async (c) => {
      const parsed = chatRequestSchema.safeParse(await c.req.json());
      if (!parsed.success) return c.json({ error: parsed.error.message }, 400);

      const { messages, effort, permissionMode } = parsed.data;
      const model = findModel(parsed.data.model);
      if (!model) return c.json({ error: `Unknown model: ${parsed.data.model}` }, 400);
      if (!model.efforts.includes(effort)) {
        return c.json({ error: `${model.label} doesn't support effort "${effort}"` }, 400);
      }

      const steps: { finishReason: FinishReason; usage: TurnUsage }[] = [];
      // Nothing is stored: the client sends the whole history on every request.
      return createAgentUIStreamResponse({
        agent,
        uiMessages: messages,
        options: { model: model.id, effort, permissionMode },
        abortSignal: c.req.raw.signal,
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
      });
    });
}
