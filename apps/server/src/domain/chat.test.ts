import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_CHAT_TITLE_LENGTH, toChatTitle } from "./chat.ts";

test("a chat title is one line, cut at the maximum length", () => {
  assert.equal(toChatTitle("  fix the\n\nbuild  "), "fix the build");
  const long = toChatTitle("x".repeat(80));
  assert.equal(long.length, MAX_CHAT_TITLE_LENGTH);
  assert.ok(long.endsWith("…"));
});
