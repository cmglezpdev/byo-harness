import type { UIMessage } from "ai";
import { and, asc, desc, eq, inArray, isNull, max, sql } from "drizzle-orm";
import type { Chat, ChatRepository } from "../../domain/chat.ts";
import type { Db } from "./client.ts";
import { chats, messages } from "./schema.ts";

type MessageRow = typeof messages.$inferSelect;

const firstArchivedAt = () => sql`coalesce(${chats.archivedAt}, ${Date.now()})`;

function toUIMessage(row: MessageRow): UIMessage {
  return {
    id: row.id,
    role: row.role,
    parts: row.parts,
    ...(row.metadata != null && { metadata: row.metadata }),
  };
}

// The driver is synchronous; the methods are async so the interface survives a switch to an async driver.
export function createChatRepository(db: Db): ChatRepository {
  return {
    async createChat({ id, title = null }) {
      const now = new Date();
      db.insert(chats).values({ id, title, createdAt: now, updatedAt: now }).onConflictDoNothing().run();
      return db.select().from(chats).where(eq(chats.id, id)).get() as Chat;
    },

    async getChat(id) {
      return db.select().from(chats).where(eq(chats.id, id)).get();
    },

    async listChats() {
      return db.select().from(chats).orderBy(desc(chats.updatedAt)).all();
    },

    async updateChat(id, { title, archived }) {
      return db.update(chats)
        .set({
          ...(title !== undefined && { title, updatedAt: new Date() }),
          ...(archived !== undefined && { archivedAt: archived ? firstArchivedAt() : null }),
        })
        .where(eq(chats.id, id))
        .returning().get();
    },

    async setTitleIfUnchanged(id, { from, to }) {
      const sameTitle = from === null ? isNull(chats.title) : eq(chats.title, from);
      return db.update(chats)
        .set({ title: to, updatedAt: new Date() })
        .where(and(eq(chats.id, id), sameTitle))
        .returning().get();
    },

    async deleteChat(id) {
      db.delete(chats).where(eq(chats.id, id)).run();
    },

    async loadMessages(chatId) {
      const rows = db.select().from(messages).where(eq(messages.chatId, chatId)).orderBy(asc(messages.position)).all();
      return rows.map(toUIMessage);
    },

    async getMessage(chatId, messageId) {
      const row = db
        .select()
        .from(messages)
        .where(and(eq(messages.chatId, chatId), eq(messages.id, messageId)))
        .get();
      return row && toUIMessage(row);
    },

    async saveMessages(chatId, uiMessages) {
      const missingId = uiMessages.findIndex((message) => !message.id);
      if (missingId !== -1) {
        throw new Error(`Message at index ${missingId} has no id; it could never be found to update it.`);
      }

      db.transaction((tx) => {
        const now = new Date();
        tx.insert(chats)
          .values({ id: chatId, createdAt: now, updatedAt: now })
          .onConflictDoUpdate({ target: chats.id, set: { updatedAt: now } })
          .run();

        const last = tx.select({ position: max(messages.position) }).from(messages).where(eq(messages.chatId, chatId)).get();
        let nextPosition = (last?.position ?? -1) + 1;

        for (const message of uiMessages) {
          tx.insert(messages)
            .values({
              chatId,
              id: message.id,
              // Used only when the row is new; an update keeps the stored position.
              position: nextPosition++,
              role: message.role,
              parts: message.parts,
              metadata: message.metadata ?? null,
              createdAt: now,
              updatedAt: now,
            })
            .onConflictDoUpdate({
              target: [messages.chatId, messages.id],
              set: {
                role: sql`excluded.role`,
                parts: sql`excluded.parts`,
                metadata: sql`excluded.metadata`,
                updatedAt: now,
              },
            })
            .run();
        }
      });
    },

    async deleteMessages(chatId, messageIds) {
      if (messageIds.length === 0) return;
      db.delete(messages).where(and(eq(messages.chatId, chatId), inArray(messages.id, messageIds))).run();
    },
  };
}
