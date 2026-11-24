import {
  createAgentUIStream,
  createIdGenerator,
  createUIMessageStream,
  type TextStreamPart,
  type ToolLoopAgent,
  type ToolSet,
  type UIMessage,
  type UIMessageStreamWriter,
} from "ai";
import { applyChatAction, type ChatAction } from "../domain/chat-action.ts";
import { toChatTitle, type Chat, type ChatRepository } from "../domain/chat.ts";
import { AppError, chatNotFound } from "../domain/errors.ts";
import { resolveModel, type Effort, type ModelInfo } from "../domain/models.ts";
import type { PermissionMode } from "../domain/permissions.ts";
import { summarizeTurnUsage, summarizeUsage, type StepUsage } from "../domain/usage.ts";
import type { ChatRuns } from "./chat-runs.ts";
import { titleTranscript, type TitleGenerator } from "./chat-title.ts";

export type AgentOptions = { model: string; effort: Effort; permissionMode: PermissionMode };

export type ChatAgent<TOOLS extends ToolSet = ToolSet> = ToolLoopAgent<AgentOptions, TOOLS>;

export type TurnRequest = AgentOptions & { chatId: string; action: ChatAction };

export type ChatTurns = ReturnType<typeof createChatTurns>;

const generateMessageId = createIdGenerator({ prefix: "msg", size: 16 });

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function createChatTurns<TOOLS extends ToolSet>({ agent, chats, runs, generateTitle }: {
  agent: ChatAgent<TOOLS>;
  chats: ChatRepository;
  runs: ChatRuns;
  generateTitle: TitleGenerator;
}) {
  async function openChat(chatId: string, action: ChatAction) {
    const existing = await chats.getChat(chatId);
    if (existing) return { history: await chats.loadMessages(chatId), created: undefined };
    if (action.type !== "user-message") throw chatNotFound(chatId);
    const title = toChatTitle(action.message.parts.map((part) => part.text).join(" "));
    return { history: [], created: await chats.createChat({ id: chatId, title }) };
  }

  async function saveResponse(chatId: string, message: UIMessage) {
    if (message.parts.length === 0) return;
    await chats.saveMessages(chatId, [message]).catch((error: unknown) => {
      console.error(`Couldn't save the response of chat ${chatId}:`, error);
    });
  }

  async function nameChat(writer: UIMessageStreamWriter, chat: Chat, firstMessage: UIMessage, abortSignal: AbortSignal) {
    try {
      const title = await generateTitle({ transcript: titleTranscript([firstMessage]), abortSignal });
      if (await chats.setTitleIfUnchanged(chat.id, { from: chat.title, to: title })) {
        writer.write({ type: "data-chat-title", data: { chatId: chat.id, title }, transient: true });
      }
    } catch (error) {
      if (!abortSignal.aborted) console.error(`Couldn't generate the title of chat ${chat.id}:`, error);
    }
  }

  async function start({ chatId, model: modelId, effort, permissionMode, action }: TurnRequest) {
    const model = resolveModel(modelId, effort);
    if (runs.isRunning(chatId)) throw new AppError("conflict", "This chat is already generating a response.");

    const { history, created } = await openChat(chatId, action);
    const turn = applyChatAction(history, action);
    await chats.saveMessages(chatId, [turn.changed]);

    const run = runs.start(chatId);
    const stream = createUIMessageStream({
      onError: errorMessage,
      execute: async ({ writer }) => {
        writer.merge(await createAgentUIStream({
          agent,
          uiMessages: turn.messages,
          options: { model: model.id, effort, permissionMode },
          abortSignal: run.abort.signal,
          generateMessageId,
          messageMetadata: trackUsage(model, effort),
          onError: errorMessage,
          onEnd: ({ responseMessage }) => saveResponse(chatId, responseMessage),
        }));
        if (created) await nameChat(writer, created, turn.changed, run.abort.signal);
      },
    });
    return { stream, run };
  }

  return {
    start,
    follow: (chatId: string) => runs.follow(chatId),
    stop: (chatId: string) => runs.stop(chatId),
  };
}

function trackUsage(model: ModelInfo, effort: Effort) {
  const steps: StepUsage[] = [];
  return ({ part }: { part: TextStreamPart<ToolSet> }) => {
    switch (part.type) {
      case "start":
        return { model: model.id, effort };
      case "finish-step":
        steps.push({ finishReason: part.finishReason, usage: summarizeUsage(part.usage, model.price, part.providerMetadata) });
        return { stepUsage: [...steps] };
      case "finish":
        return { usage: summarizeTurnUsage(part.totalUsage, model.price, steps.map((step) => step.usage)) };
    }
  };
}
