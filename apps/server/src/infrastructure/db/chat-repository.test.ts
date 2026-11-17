import assert from "node:assert/strict";
import { test } from "node:test";
import type { UIMessage } from "ai";
import { createChatRepository } from "./chat-repository.ts";
import { openDatabase } from "./client.ts";

const user = (id: string, text: string): UIMessage => ({ id, role: "user", parts: [{ type: "text", text }] });

test("saveMessages appends new messages in order and round-trips parts and metadata", async () => {
  const repo = createChatRepository(openDatabase(":memory:"));
  const assistant: UIMessage = {
    id: "a1",
    role: "assistant",
    metadata: { model: "m" },
    parts: [
      { type: "tool-bash", toolCallId: "c1", state: "approval-requested", input: { command: "ls" }, approval: { id: "ap1" } },
    ],
  };

  await repo.saveMessages("chat", [user("u1", "hi"), assistant]);

  assert.deepEqual(await repo.loadMessages("chat"), [user("u1", "hi"), assistant]);
  assert.ok(await repo.getChat("chat"), "saveMessages creates the chat");
});

test("saving a known id replaces it in place instead of appending", async () => {
  const repo = createChatRepository(openDatabase(":memory:"));
  await repo.saveMessages("chat", [user("u1", "first"), user("u2", "second")]);

  await repo.saveMessages("chat", [user("u1", "edited"), user("u3", "third")]);

  const loaded = await repo.loadMessages("chat");
  assert.deepEqual(loaded.map((m) => m.id), ["u1", "u2", "u3"]);
  assert.deepEqual(await repo.getMessage("chat", "u1"), user("u1", "edited"));
});

test("message ids are scoped to their chat", async () => {
  const repo = createChatRepository(openDatabase(":memory:"));
  await repo.saveMessages("a", [user("same", "in a")]);
  await repo.saveMessages("b", [user("same", "in b")]);

  assert.deepEqual(await repo.getMessage("a", "same"), user("same", "in a"));
  assert.deepEqual(await repo.getMessage("b", "same"), user("same", "in b"));
});

test("deleteChat removes its messages", async () => {
  const repo = createChatRepository(openDatabase(":memory:"));
  await repo.saveMessages("chat", [user("u1", "hi")]);

  await repo.deleteChat("chat");

  assert.equal(await repo.getChat("chat"), undefined);
  assert.deepEqual(await repo.loadMessages("chat"), []);
});

test("saveMessages rejects a message without an id", async () => {
  const repo = createChatRepository(openDatabase(":memory:"));
  await assert.rejects(repo.saveMessages("chat", [user("", "hi")]), /no id/);
  assert.equal(await repo.getChat("chat"), undefined, "nothing is written");
});
