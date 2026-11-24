import assert from "node:assert/strict";
import { test } from "node:test";
import type { UIMessage } from "ai";
import { applyChatAction, type ChatAction } from "./chat-action.ts";
import { AppError } from "./errors.ts";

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
const answer = (...ids: string[]): ChatAction => ({
  type: "tool-approvals",
  approvals: ids.map((approvalId) => ({ approvalId, approved: true })),
});
const fails = (kind: AppError["kind"], message?: RegExp) => (error: unknown) =>
  error instanceof AppError && error.kind === kind && (!message || message.test(error.message));

test("a user message is appended with role user", () => {
  const turn = applyChatAction([], say("u1", "hi"));
  assert.deepEqual(turn.changed, { id: "u1", role: "user", parts: [{ type: "text", text: "hi" }] });
  assert.deepEqual(turn.messages, [turn.changed]);
});

test("a user message is refused while approvals are pending, or when its id exists", () => {
  assert.throws(() => applyChatAction([user, waiting], say("u2", "hi")), fails("conflict"));
  assert.throws(() => applyChatAction([user], say("u1", "again")), fails("conflict"));
});

test("answers update the pending parts in place and keep everything else", () => {
  const turn = applyChatAction([user, waiting], {
    type: "tool-approvals",
    approvals: [
      { approvalId: "ap1", approved: true },
      { approvalId: "ap2", approved: false, reason: "not now" },
    ],
  });
  assert.equal(turn.changed.id, "a1");
  assert.deepEqual(turn.changed.parts, [
    { ...waiting.parts[0], state: "approval-responded", approval: { id: "ap1", approved: true, reason: undefined } },
    { ...waiting.parts[1], state: "approval-responded", approval: { id: "ap2", approved: false, reason: "not now" } },
  ]);
  assert.deepEqual(turn.messages, [user, turn.changed]);
});

test("answers must match exactly the pending approvals", () => {
  assert.throws(() => applyChatAction([user, waiting], answer("ap1")), fails("invalid", /missing ap2/));
  assert.throws(() => applyChatAction([user, waiting], answer("ap1", "ap2", "ap3")), fails("conflict", /ap3/));
  assert.throws(() => applyChatAction([user, waiting], answer("ap1", "ap1", "ap2")), fails("invalid", /more than once/));
  assert.throws(() => applyChatAction([user], answer("ap1")), fails("conflict"));
});
