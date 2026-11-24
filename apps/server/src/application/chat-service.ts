import type { ChatRepository, ChatUpdate } from "../domain/chat.ts";
import { AppError, chatNotFound } from "../domain/errors.ts";
import type { ChatRuns } from "./chat-runs.ts";
import { titleTranscript, type TitleGenerator } from "./chat-title.ts";

export type ChatService = ReturnType<typeof createChatService>;

export function createChatService({ chats, runs, generateTitle }: {
  chats: ChatRepository;
  runs: ChatRuns;
  generateTitle: TitleGenerator;
}) {
  async function requireChat(chatId: string) {
    const chat = await chats.getChat(chatId);
    if (!chat) throw chatNotFound(chatId);
    return chat;
  }

  return {
    list: () => chats.listChats(),

    async messages(chatId: string) {
      await requireChat(chatId);
      return chats.loadMessages(chatId);
    },

    async update(chatId: string, update: ChatUpdate) {
      const chat = await chats.updateChat(chatId, update);
      if (!chat) throw chatNotFound(chatId);
      return chat;
    },

    async remove(chatId: string) {
      await requireChat(chatId);
      await chats.deleteChat(chatId);
      runs.stop(chatId);
    },

    async regenerateTitle(chatId: string, abortSignal: AbortSignal) {
      const chat = await requireChat(chatId);
      const transcript = titleTranscript(await chats.loadMessages(chatId));
      if (!transcript) throw new AppError("conflict", "This chat has no conversation text.");

      const title = await generateTitle({ transcript, abortSignal }).catch((error: unknown) => {
        if (!abortSignal.aborted) console.error(`Couldn't regenerate the title of chat ${chatId}:`, error);
        throw new AppError("unavailable", "Couldn't regenerate the chat title.");
      });

      const updated = await chats.setTitleIfUnchanged(chatId, { from: chat.title, to: title });
      if (updated) return updated;
      await requireChat(chatId);
      throw new AppError("conflict", "The chat title changed while regenerating.");
    },
  };
}
