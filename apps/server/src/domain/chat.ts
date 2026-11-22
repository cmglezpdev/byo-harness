import type { UIMessage } from "ai";

export interface Chat {
  id: string;
  title: string | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export const MAX_CHAT_TITLE_LENGTH = 60;

export function toChatTitle(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > MAX_CHAT_TITLE_LENGTH ? `${line.slice(0, MAX_CHAT_TITLE_LENGTH - 1).trimEnd()}…` : line;
}

export type ChatUpdate = { title?: string; archived?: boolean };

/**
 * Where chats and their messages live. Messages are stored as whole UIMessages
 * (parts and metadata as JSON), so whatever useChat renders is what comes back.
 *
 * Message ids are unique per chat, not globally: the client picks them, so two
 * chats may reuse one.
 */
export interface ChatRepository {
  /** Creates the chat, or returns it unchanged if `id` already exists. */
  createChat(chat: { id: string; title?: string | null }): Promise<Chat>;
  getChat(id: string): Promise<Chat | undefined>;
  /** Most recently updated first. */
  listChats(): Promise<Chat[]>;
  updateChat(id: string, update: ChatUpdate): Promise<Chat | undefined>;
  setTitleIfUnchanged(id: string, title: { from: string | null; to: string }): Promise<Chat | undefined>;
  /** Also deletes its messages. */
  deleteChat(id: string): Promise<void>;

  /** All messages of the chat in conversation order; empty if the chat doesn't exist. */
  loadMessages(chatId: string): Promise<UIMessage[]>;
  getMessage(chatId: string, messageId: string): Promise<UIMessage | undefined>;
  /**
   * Upserts by message id, in one transaction. A known id gets its role, parts and
   * metadata replaced and keeps its place in the conversation; a new id is appended
   * after the existing messages, in array order. Creates the chat if it doesn't
   * exist and bumps its `updatedAt`.
   *
   * Throws if a message has an empty id. Every message needs a real id to be found again.
   */
  saveMessages(chatId: string, messages: UIMessage[]): Promise<void>;
  deleteMessages(chatId: string, messageIds: string[]): Promise<void>;
}
