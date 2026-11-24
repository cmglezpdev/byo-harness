import assert from "node:assert/strict";
import { test } from "node:test";
import type { UIMessage } from "ai";
import { z } from "zod";
import { deferred, say, scriptedModel, testApp } from "./test-harness.ts";

const hello: UIMessage = { id: "user", role: "user", parts: [{ type: "text", text: "Hi there" }] };

test("PATCH updates chat settings and preserves the history through archive and restore", async () => {
  const app = testApp();
  await app.chats.saveMessages("chat", [hello]);
  const messages = async () => (await app.routes.request("/chats/chat/messages")).json();

  const archived = await app.patch("chat", { archived: true, title: "  New title  " });
  assert.equal(archived.status, 200);
  const saved = z.strictObject({
    id: z.string(),
    title: z.string(),
    archivedAt: z.iso.datetime(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  }).parse(await archived.json());
  assert.equal(saved.title, "New title");
  assert.deepEqual(await (await app.routes.request("/chats")).json(), [saved]);

  const repeated = await app.patch("chat", { archived: true });
  assert.equal(repeated.status, 200);
  assert.deepEqual(await repeated.json(), saved);
  assert.deepEqual(await messages(), [hello]);

  const restored = await app.patch("chat", { archived: false });
  assert.equal(restored.status, 200);
  assert.partialDeepStrictEqual(await restored.json(), { archivedAt: null, title: "New title" });
  assert.deepEqual(await messages(), [hello]);

  for (const body of ["{", "{}", '{"title":" "}', '{"archived":"true"}', '{"title":"Other","unknown":true}']) {
    assert.equal((await app.patch("chat", body)).status, 400, body);
  }
  assert.equal((await app.chats.getChat("chat"))?.title, "New title");
  assert.equal((await app.patch("missing", { archived: true })).status, 404);
});

test("regeneration sends the full conversation text in order and persists the returned title", async () => {
  const toolPart = {
    type: "tool-lookup", toolCallId: "call-1", state: "output-available", input: "private input", output: "private output",
  } satisfies UIMessage["parts"][number];
  const app = testApp({
    generateTitle: async ({ transcript }) => {
      assert.equal(transcript, [
        "user: Hello",
        "assistant: Hola",
        "user: Revisemos la migración de SQLite",
        "assistant: Hay que conservar el historial.",
      ].join("\n"));
      return "Migración de SQLite";
    },
  });
  await app.chats.saveMessages("no-text", [{ id: "a1", role: "assistant", parts: [toolPart] }]);
  await app.chats.saveMessages("chat", [
    { id: "u1", role: "user", parts: [{ type: "text", text: "Hello" }] },
    { id: "a1", role: "assistant", parts: [{ type: "text", text: "Hola" }] },
    { id: "u2", role: "user", parts: [{ type: "text", text: "Revisemos" }, { type: "text", text: "la migración de SQLite" }] },
    { id: "a2", role: "assistant", parts: [toolPart, { type: "reasoning", text: "Private reasoning" }, { type: "text", text: "Hay que conservar el historial." }] },
  ]);

  const response = await app.regenerateTitle();
  assert.equal(response.status, 200);
  assert.partialDeepStrictEqual(await response.json(), { title: "Migración de SQLite" });
  assert.equal((await app.chats.getChat("chat"))?.title, "Migración de SQLite");
  assert.equal((await app.regenerateTitle("no-text")).status, 409);
  assert.equal((await app.regenerateTitle("missing")).status, 404);
});

for (const initial of [true, false]) {
  test(`a manual title wins over pending ${initial ? "initial generation" : "regeneration"}`, { timeout: 3000 }, async () => {
    const started = deferred<void>();
    const generated = deferred<string>();
    const app = testApp({
      generateTitle: async () => {
        started.resolve();
        return generated.promise;
      },
    });
    if (!initial) await app.chats.saveMessages("chat", [hello]);

    const generating = initial ? app.post(say("Hi there")) : app.regenerateTitle();
    await started.promise;
    assert.equal((await app.patch("chat", { title: "My manual title" })).status, 200);
    generated.resolve("Generated title");

    const response = await generating;
    if (initial) assert.ok(!(await response.text()).includes("data-chat-title"));
    else assert.equal(response.status, 409);
    assert.equal((await app.chats.getChat("chat"))?.title, "My manual title");
  });
}

for (const titleFirst of [true, false]) {
  test(`title is persisted and delivered when ${titleFirst ? "title" : "answer"} finishes first`, { timeout: 3000 }, async () => {
    const answerDone = deferred<void>();
    const title = deferred<string>();
    let titleCalls = 0;
    const app = testApp({
      model: scriptedModel({ text: "Hello", holdTextUntil: answerDone.promise }),
      generateTitle: async ({ transcript }) => {
        titleCalls++;
        assert.equal(transcript, "user: Hi there");
        return title.promise;
      },
    });

    const reader = (await app.post(say("Hi there"))).body!.getReader();
    const decoder = new TextDecoder();
    let received = "";
    const readUntil = async (marker: string) => {
      while (!received.includes(marker)) {
        const next = await reader.read();
        assert.equal(next.done, false, `stream closed before ${marker}`);
        received += decoder.decode(next.value, { stream: true });
      }
    };

    await readUntil('"delta":"Hello"');
    assert.equal((await app.chats.getChat("chat"))?.title, "Hi there");
    assert.ok(!received.includes("data-chat-title"));
    if (titleFirst) {
      title.resolve("Friendly greeting");
      await readUntil("data-chat-title");
      assert.ok(!received.includes('"type":"finish"'));
      answerDone.resolve();
    } else {
      answerDone.resolve();
      await readUntil('"type":"finish"');
      assert.ok(!received.includes("data-chat-title"));
      title.resolve("Friendly greeting");
      await readUntil("data-chat-title");
    }
    assert.equal((await app.chats.getChat("chat"))?.title, "Friendly greeting", "saved before notification");

    for (let next = await reader.read(); !next.done; next = await reader.read()) {
      received += decoder.decode(next.value, { stream: true });
    }
    assert.ok(received.includes('"data":{"chatId":"chat","title":"Friendly greeting"},"transient":true'));
    const history = await app.chats.loadMessages("chat");
    assert.equal(history.length, 2);
    assert.ok(history[1]?.parts.some((part) => part.type === "text" && part.text === "Hello"));
    assert.ok(history.every((message) => message.parts.every((part) => part.type !== "data-chat-title")));

    assert.ok(!(await (await app.post(say("Again", "user-2"))).text()).includes("data-chat-title"));
    assert.equal(titleCalls, 1, "later messages do not regenerate the title");
  });
}

for (const failure of ["generation", "persistence"]) {
  test(`title ${failure} failure keeps the provisional title and assistant response`, async (t) => {
    t.mock.method(console, "error", () => {});
    const app = testApp({
      generateTitle: async () => {
        if (failure === "generation") throw new Error("Provider unavailable");
        return "Friendly greeting";
      },
    });
    if (failure === "persistence") {
      t.mock.method(app.chats, "setTitleIfUnchanged", async () => { throw new Error("DB unavailable"); });
    }

    const stream = await (await app.post(say("Hi there"))).text();
    assert.ok(stream.includes('"delta":"Hello"'));
    assert.ok(!stream.includes("data-chat-title"));
    assert.ok(!stream.includes('"type":"error"'));
    assert.equal((await app.chats.getChat("chat"))?.title, "Hi there");
    assert.equal((await app.chats.loadMessages("chat")).length, 2);
  });
}
