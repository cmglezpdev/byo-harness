import assert from "node:assert/strict";
import { test } from "node:test";
import { chatActionSchema } from "./schemas.ts";

test("the action schema keeps only text parts and drops fields the client adds", () => {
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
