import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { isToolUIPart, type UIMessage } from "ai";
import { z } from "zod";
import { DEFAULT_MODEL } from "../domain/models.ts";
import type { PermissionMode } from "../domain/permissions.ts";
import { defineTool } from "../domain/tool.ts";
import { writeFileTool } from "../infrastructure/tools/write-file.ts";
import { answer, say, scriptedModel, testApp } from "./test-harness.ts";

const lookup = (readOnly: boolean) => defineTool({
  name: "lookup",
  description: "Look something up.",
  inputSchema: z.object({}),
  readOnly,
  execute: async () => ({ content: "A result", isError: false }),
});

const stepUsageEvent = z.object({
  type: z.literal("message-metadata"),
  messageMetadata: z.object({
    stepUsage: z.array(z.object({
      finishReason: z.string(),
      usage: z.object({ inputTokens: z.number(), outputTokens: z.number(), costUsd: z.number() }),
    })),
  }),
});

function stepUsageSnapshots(stream: string) {
  return stream.split("\n")
    .filter((line) => line.startsWith("data: ") && line !== "data: [DONE]")
    .flatMap((line) => {
      const event = stepUsageEvent.safeParse(JSON.parse(line.slice(6)));
      return event.success ? [event.data.messageMetadata.stepUsage] : [];
    });
}

test("the stream delivers model, effort and Gateway cost to the message", async () => {
  const app = testApp({
    model: scriptedModel({
      text: "Hello",
      input: { total: 1000, noCache: 100, cacheRead: 600, cacheWrite: 300 },
      output: { total: 200, text: 150, reasoning: 50 },
      cost: "0.123",
    }),
  });

  const response = await app.post(say("Hi"));
  assert.equal(response.status, 200);
  const stream = await response.text();
  for (const expected of [`"model":"${DEFAULT_MODEL.id}"`, '"costUsd":0.123', '"costSource":"gateway"', '"cacheWriteTokens":300', '"steps":1']) {
    assert.ok(stream.includes(expected), expected);
  }
});

test("tool round trips sum independent call costs while token totals are not summed twice", async () => {
  const app = testApp({
    tools: [lookup(true)],
    model: scriptedModel(
      { toolCall: { name: "lookup" }, input: { total: 1000, noCache: 1000 }, output: { total: 20, text: 20 }, cost: "0.01" },
      { text: "Found it", input: { total: 1300, noCache: 1300 }, output: { total: 50, text: 50 }, cost: "0.02" },
    ),
  });

  const stream = await (await app.post(say("Look it up"), "read-only")).text();
  assert.equal(app.model.doStreamCalls.length, 2);
  assert.ok(app.model.doStreamCalls[1]?.prompt.some((message) => message.role === "tool"));
  for (const expected of ['"costUsd":0.03', '"inputTokens":2300', '"outputTokens":70', '"steps":2', '"costSource":"gateway"']) {
    assert.ok(stream.includes(expected), expected);
  }

  const snapshots = stepUsageSnapshots(stream);
  assert.deepEqual(snapshots.map((steps) => steps.length), [1, 2]);
  assert.deepEqual(snapshots[1], [
    { finishReason: "tool-calls", usage: { inputTokens: 1000, outputTokens: 20, costUsd: 0.01 } },
    { finishReason: "stop", usage: { inputTokens: 1300, outputTokens: 50, costUsd: 0.02 } },
  ]);
  assert.equal(stream.match(/"type":"finish-step"/g)?.length, 2);
});

test("a paused approval is stored, answered by id, and the same assistant message is continued", async () => {
  const app = testApp({
    tools: [lookup(false)],
    model: scriptedModel({ toolCall: { name: "lookup" } }, { text: "Found it" }),
  });
  const stored = async () => (await (await app.routes.request("/chats/chat/messages")).json()) as UIMessage[];

  await (await app.post(say("Look it up", "u1"))).text();
  const [, paused] = await stored();
  const tool = paused?.parts.find(isToolUIPart);
  assert.equal(tool?.state, "approval-requested");
  assert.ok(paused?.id, "the assistant message gets a server id");

  assert.equal((await app.post(say("hello?", "u2"))).status, 409);

  const approval = answer(tool!.approval!.id);
  const approved = await app.post(approval);
  assert.equal(approved.status, 200);
  await approved.text();
  const history = await stored();
  assert.deepEqual(history.map((m) => m.id), ["u1", paused!.id], "continued in place, not appended");
  assert.equal(history[1]!.parts.find(isToolUIPart)?.state, "output-available");
  assert.ok(history[1]!.parts.some((part) => part.type === "text" && part.text === "Found it"));

  assert.equal((await app.post(approval)).status, 409, "an approval can be answered once");
  assert.equal((await app.routes.request("/chats/missing/messages")).status, 404);
  const [listed] = (await (await app.routes.request("/chats")).json()) as { id: string; title: string }[];
  assert.deepEqual([listed?.id, listed?.title], ["chat", "Look it up"], "titled after its first message");
});

async function proposeWrite(t: TestContext, { existing, mode = "supervised" }: { existing?: string; mode?: PermissionMode }) {
  const directory = await mkdtemp(join(tmpdir(), "byo-write-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const path = existing === undefined ? join(directory, "new", "note.txt") : join(directory, "note.txt");
  if (existing !== undefined) await writeFile(path, existing);

  const app = testApp({
    tools: [writeFileTool],
    model: scriptedModel({ toolCall: { name: "write_file", input: { path, content: "proposed\n" } } }, {}),
  });
  const stream = await (await app.post(say("Write it"), mode)).text();
  const tool = (await app.chats.loadMessages("chat"))[1]?.parts.find(isToolUIPart);

  return {
    path,
    stream,
    preview: tool?.state === "approval-requested" ? tool.approval.requestReason ?? "" : undefined,
    respond: async (approved: boolean, respondMode: PermissionMode = mode) => {
      assert.ok(tool?.state === "approval-requested");
      const response = await app.post(answer(tool.approval.id, approved), respondMode);
      assert.equal(response.status, 200);
      return response.text();
    },
  };
}

test("an edit is previewed as a diff and written only after approval", async (t) => {
  const write = await proposeWrite(t, { existing: "original\n" });
  assert.match(write.stream, /tool-approval-request/);
  assert.match(write.stream, /\+proposed/);
  assert.match(write.preview ?? "", /-original/);
  assert.match(write.preview ?? "", /\+proposed/);
  assert.equal(await readFile(write.path, "utf8"), "original\n");

  await write.respond(true);
  assert.equal(await readFile(write.path, "utf8"), "proposed\n");
});

test("a new file is previewed and created only after approval", async (t) => {
  const write = await proposeWrite(t, { mode: "read-only" });
  assert.match(write.preview ?? "", /"isNew":true/);
  await assert.rejects(readFile(write.path, "utf8"), { code: "ENOENT" });

  await write.respond(true);
  assert.equal(await readFile(write.path, "utf8"), "proposed\n");
});

test("a denied write leaves the file unchanged", async (t) => {
  const write = await proposeWrite(t, { existing: "original\n" });
  await write.respond(false);
  assert.equal(await readFile(write.path, "utf8"), "original\n");
});

test("a file changed after the preview is not overwritten", async (t) => {
  const write = await proposeWrite(t, { existing: "original\n" });
  await writeFile(write.path, "external change\n");

  assert.match(await write.respond(true, "full-access"), /The file changed after the diff was prepared/);
  assert.equal(await readFile(write.path, "utf8"), "external change\n");
});

test("full access writes without asking", async (t) => {
  const write = await proposeWrite(t, { existing: "original\n", mode: "full-access" });
  assert.doesNotMatch(write.stream, /tool-approval-request/);
  assert.equal(write.preview, undefined);
  assert.equal(await readFile(write.path, "utf8"), "proposed\n");
});
