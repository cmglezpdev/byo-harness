import type { UIMessage } from "ai";

export interface Chat {
  id: string;
  title: string | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type ChatUpdate = { title?: string; archived?: boolean };

export const MAX_CHAT_TITLE_LENGTH = 60;

export function toChatTitle(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > MAX_CHAT_TITLE_LENGTH ? `${line.slice(0, MAX_CHAT_TITLE_LENGTH - 1).trimEnd()}…` : line;
}

export interface ChatRepository {
  createChat(chat: { id: string; title?: string | null }): Promise<Chat>;
  getChat(id: string): Promise<Chat | undefined>;
  listChats(): Promise<Chat[]>;
  updateChat(id: string, update: ChatUpdate): Promise<Chat | undefined>;
  setTitleIfUnchanged(id: string, title: { from: string | null; to: string }): Promise<Chat | undefined>;
  deleteChat(id: string): Promise<void>;
  loadMessages(chatId: string): Promise<UIMessage[]>;
  getMessage(chatId: string, messageId: string): Promise<UIMessage | undefined>;
  saveMessages(chatId: string, messages: UIMessage[]): Promise<void>;
  deleteMessages(chatId: string, messageIds: string[]): Promise<void>;
}
