import assert from "node:assert/strict";
import { test } from "node:test";
import type { UIMessage } from "ai";
import { applyChatAction, chatActionSchema, chatTitle, type ChatAction } from "./chat-turn.ts";

const user: UIMessage = { id: "u1", role: "user", parts: [{ type: "text", text: "run both" }] };
const waiting: UIMessage = {
  id: "a1",
  role: "assistant",
  parts: [
    { type: "tool-bash", toolCallId: "c1", state: "approval-requested", input: { command: "ls" }, approval: { id: "ap1" } },
    { type: "tool-bash", toolCallId: "c2", state: "approval-requested", input: { command: "pwd" }, approval: { id: "ap2" } },
  ],
};
const say = (id: string, text: string): ChatAction => ({
  type: "user-message",
  message: { id, parts: [{ type: "text", text }] },
});

test("a user message is appended with role user", () => {
  const turn = applyChatAction([], say("u1", "hi"));
  assert.ok(turn.ok);
  assert.deepEqual(turn.changed, { id: "u1", role: "user", parts: [{ type: "text", text: "hi" }] });
  assert.deepEqual(turn.messages, [turn.changed]);
});

test("a user message is refused while approvals are pending, or when its id exists", () => {
  assert.deepEqual(applyChatAction([user, waiting], say("u2", "hi")).ok, false);
  const reused = applyChatAction([user], say("u1", "again"));
  assert.ok(!reused.ok && reused.status === 409);
});

test("answers update the pending parts in place and keep everything else", () => {
  const turn = applyChatAction([user, waiting], {
    type: "tool-approvals",
    approvals: [
      { approvalId: "ap1", approved: true },
      { approvalId: "ap2", approved: false, reason: "not now" },
    ],
  });
  assert.ok(turn.ok);
  assert.equal(turn.changed.id, "a1");
  assert.deepEqual(turn.changed.parts, [
    { ...waiting.parts[0], state: "approval-responded", approval: { id: "ap1", approved: true, reason: undefined } },
    { ...waiting.parts[1], state: "approval-responded", approval: { id: "ap2", approved: false, reason: "not now" } },
  ]);
  assert.deepEqual(turn.messages, [user, turn.changed]);
});

test("answers must match exactly the pending approvals", () => {
  const answer = (...ids: string[]) =>
    applyChatAction([user, waiting], {
      type: "tool-approvals",
      approvals: ids.map((approvalId) => ({ approvalId, approved: true })),
    });
  assert.match((answer("ap1") as { error: string }).error, /missing ap2/);
  assert.match((answer("ap1", "ap2", "ap3") as { error: string }).error, /ap3/);
  assert.match((answer("ap1", "ap1", "ap2") as { error: string }).error, /more than once/);
  const nothingPending = applyChatAction([user], { type: "tool-approvals", approvals: [{ approvalId: "ap1", approved: true }] });
  assert.ok(!nothingPending.ok && nothingPending.status === 409);
});

test("the schema keeps only text parts and drops fields the client adds", () => {
  const parsed = chatActionSchema.parse({
    type: "user-message",
    message: { id: "u1", role: "assistant", parts: [{ type: "text", text: "hi", state: "done" }] },
  });
  assert.deepEqual(parsed, { type: "user-message", message: { id: "u1", parts: [{ type: "text", text: "hi" }] } });
  assert.equal(
    chatActionSchema.safeParse({ type: "user-message", message: { id: "u1", parts: [{ type: "tool-bash" }] } }).success,
    false,
  );
});

test("a chat title is the first message on one line, cut at 60 characters", () => {
  assert.equal(chatTitle([{ text: "  fix the\n\nbuild  " }]), "fix the build");
  const long = chatTitle([{ text: "x".repeat(80) }]);
  assert.equal(long.length, 60);
  assert.ok(long.endsWith("…"));
});
