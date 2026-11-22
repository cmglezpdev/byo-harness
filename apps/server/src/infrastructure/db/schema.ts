import type { UIMessage } from "ai";
import { integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

// After changing this file, run `pnpm db:generate` to write a new migration in drizzle/.
// The server applies pending migrations on startup.

export const chats = sqliteTable("chats", {
  id: text("id").primaryKey(),
  title: text("title"),
  archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const messages = sqliteTable(
  "messages",
  {
    chatId: text("chat_id")
      .notNull()
      .references(() => chats.id, { onDelete: "cascade" }),
    id: text("id").notNull(),
    // Conversation order inside the chat. Gaps are fine; only the order matters.
    position: integer("position").notNull(),
    role: text("role", { enum: ["system", "user", "assistant"] }).notNull(),
    // Stored whole: UIMessage part shapes change between AI SDK versions, so they aren't normalized.
    parts: text("parts", { mode: "json" }).$type<UIMessage["parts"]>().notNull(),
    metadata: text("metadata", { mode: "json" }).$type<unknown>(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.chatId, table.id] }),
    uniqueIndex("messages_chat_position").on(table.chatId, table.position),
  ],
);
