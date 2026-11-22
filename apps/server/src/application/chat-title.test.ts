import assert from "node:assert/strict";
import { test } from "node:test";
import type { UIMessage } from "ai";
import { titleTranscript } from "./chat-title.ts";

const text = (id: string, role: UIMessage["role"], value: string): UIMessage => ({ id, role, parts: [{ type: "text", text: value }] });

test("the transcript cuts long assistant replies and keeps the newest messages", () => {
  const transcript = titleTranscript([
    text("u1", "user", "do you have the matt pocock skills?"),
    text("a1", "assistant", "Yes. ".repeat(100)),
  ]);
  const [user, assistant] = transcript.split("\n");
  assert.equal(user, "user: do you have the matt pocock skills?");
  assert.ok(assistant!.length < 220 && assistant!.endsWith("…"));

  const many = Array.from({ length: 30 }, (_, i) => text(`u${i}`, "user", `message ${i} ${"x".repeat(400)}`));
  const kept = titleTranscript(many);
  assert.ok(kept.length <= 4_000);
  assert.ok(kept.endsWith(`message 29 ${"x".repeat(400)}`));
  assert.equal(titleTranscript([{ id: "a", role: "assistant", parts: [{ type: "reasoning", text: "hidden" }] }]), "");
});
