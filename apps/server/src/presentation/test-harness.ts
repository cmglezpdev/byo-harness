import { MockLanguageModelV4 } from "ai/test";
import { ChatRuns } from "../application/chat-runs.ts";
import { createChatService } from "../application/chat-service.ts";
import type { TitleGenerator } from "../application/chat-title.ts";
import { createChatTurns } from "../application/chat-turns.ts";
import { DEFAULT_MODEL } from "../domain/models.ts";
import type { PermissionMode } from "../domain/permissions.ts";
import type { Tool } from "../domain/tool.ts";
import { createChatAgent } from "../infrastructure/ai/agent.ts";
import { createChatRepository } from "../infrastructure/db/chat-repository.ts";
import { openDatabase } from "../infrastructure/db/client.ts";
import { chatRoutes } from "./chat-routes.ts";

type Tokens<Keys extends string> = Partial<Record<Keys, number>>;

export type ScriptedStep = {
  text?: string;
  toolCall?: { name: string; input?: unknown };
  holdTextUntil?: Promise<void>;
  input?: Tokens<"total" | "noCache" | "cacheRead" | "cacheWrite">;
  output?: Tokens<"total" | "text" | "reasoning">;
  cost?: string;
};

export function scriptedModel(...steps: ScriptedStep[]) {
  const model: MockLanguageModelV4 = new MockLanguageModelV4({
    doStream: async () => {
      const call = model.doStreamCalls.length;
      const step = steps[Math.min(call, steps.length) - 1] ?? {};
      return {
        stream: new ReadableStream({
          async start(controller) {
            controller.enqueue({ type: "stream-start", warnings: [] });
            if (step.text !== undefined) {
              controller.enqueue({ type: "text-start", id: "text" });
              controller.enqueue({ type: "text-delta", id: "text", delta: step.text });
              await step.holdTextUntil;
              controller.enqueue({ type: "text-end", id: "text" });
            }
            if (step.toolCall) {
              const { name, input = {} } = step.toolCall;
              controller.enqueue({ type: "tool-call", toolCallId: `${name}-${call}`, toolName: name, input: JSON.stringify(input) });
            }
            controller.enqueue({
              type: "finish",
              finishReason: { unified: step.toolCall ? "tool-calls" : "stop", raw: undefined },
              usage: {
                inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0, ...step.input },
                outputTokens: { total: 5, text: 5, reasoning: 0, ...step.output },
              },
              ...(step.cost !== undefined && { providerMetadata: { gateway: { cost: step.cost } } }),
            });
            controller.close();
          },
        }),
      };
    },
  });
  return model;
}

export const keepMessageTitle: TitleGenerator = async ({ transcript }) => transcript.replace(/^user: /, "");

export function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

export const say = (text: string, id = "user") => ({
  type: "user-message",
  message: { id, parts: [{ type: "text", text }] },
});

export const answer = (approvalId: string, approved = true) => ({
  type: "tool-approvals",
  approvals: [{ approvalId, approved }],
});

const json = (method: string, body: unknown) => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: typeof body === "string" ? body : JSON.stringify(body),
});

export function testApp({
  model = scriptedModel({ text: "Hello" }),
  tools = [],
  generateTitle = keepMessageTitle,
}: { model?: MockLanguageModelV4; tools?: Tool[]; generateTitle?: TitleGenerator } = {}) {
  const chats = createChatRepository(openDatabase(":memory:"));
  const runs = new ChatRuns();
  const agent = createChatAgent({ tools, languageModel: () => model });
  const routes = chatRoutes({
    chats: createChatService({ chats, runs, generateTitle }),
    turns: createChatTurns({ chats, runs, generateTitle, agent }),
  });

  return {
    chats,
    model,
    routes,
    post: (action: object, permissionMode: PermissionMode = "supervised") =>
      routes.request("/chat", json("POST", {
        chatId: "chat",
        model: DEFAULT_MODEL.id,
        effort: DEFAULT_MODEL.defaultEffort,
        permissionMode,
        ...action,
      })),
    patch: (chatId: string, body: unknown) => routes.request(`/chats/${chatId}`, json("PATCH", body)),
    regenerateTitle: (chatId = "chat") => routes.request(`/chats/${chatId}/title/regenerate`, { method: "POST" }),
  };
}
