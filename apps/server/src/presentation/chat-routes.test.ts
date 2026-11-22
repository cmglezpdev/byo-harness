import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isToolUIPart, ToolLoopAgent, type UIMessage } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { z } from 'zod';
import type { generateChatTitle } from '../application/chat-title.ts';
import { DEFAULT_MODEL, EFFORTS } from '../domain/models.ts';
import { PERMISSION_MODES } from '../domain/permissions.ts';
import { createChatRepository } from '../infrastructure/db/chat-repository.ts';
import { openDatabase } from '../infrastructure/db/client.ts';
import { chatRoutes } from './chat-routes.ts';

const keepMessageTitle: typeof generateChatTitle = async ({ transcript }) => transcript.replace(/^user: /, '');

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function titleTestAgent(answerReady: Promise<void>) {
  return new ToolLoopAgent({
    model: new MockLanguageModelV4({
      doStream: async () => ({
        stream: new ReadableStream({
          async start(controller) {
            controller.enqueue({ type: 'stream-start', warnings: [] });
            controller.enqueue({ type: 'text-start', id: 'answer' });
            controller.enqueue({ type: 'text-delta', id: 'answer', delta: 'Hello' });
            await answerReady;
            controller.enqueue({ type: 'text-end', id: 'answer' });
            controller.enqueue({
              type: 'finish', finishReason: { unified: 'stop', raw: 'stop' },
              usage: {
                inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
                outputTokens: { total: 5, text: 5, reasoning: 0 },
              },
            });
            controller.close();
          },
        }),
      }),
    }),
    callOptionsSchema: z.object({ model: z.string(), effort: z.enum(EFFORTS) }),
  });
}

const titleRequest = (messageId = 'user') => ({
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    chatId: 'chat', type: 'user-message', message: { id: messageId, parts: [{ type: 'text', text: 'Hi there' }] },
    model: DEFAULT_MODEL.id, effort: DEFAULT_MODEL.defaultEffort, permissionMode: PERMISSION_MODES[0],
  }),
});

const chatPatch = (body: string) => ({
  method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body,
});

test('PATCH updates chat settings and preserves the history through archive and restore', async () => {
  const chats = createChatRepository(openDatabase(':memory:'));
  const message: UIMessage = { id: 'user', role: 'user', parts: [{ type: 'text', text: 'Hi there' }] };
  await chats.saveMessages('chat', [message]);
  const routes = chatRoutes(titleTestAgent(Promise.resolve()), chats, keepMessageTitle);

  const archived = await routes.request('/chats/chat', chatPatch('{"archived":true,"title":"  New title  "}'));
  assert.equal(archived.status, 200);
  const saved = z.strictObject({
    id: z.string(),
    title: z.string(),
    archivedAt: z.iso.datetime(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  }).parse(await archived.json());
  assert.equal(saved.title, 'New title');
  const listed = await routes.request('/chats');
  assert.deepEqual(await listed.json(), [saved]);
  const repeated = await routes.request('/chats/chat', chatPatch('{"archived":true}'));
  assert.equal(repeated.status, 200);
  assert.deepEqual(await repeated.json(), saved);
  assert.deepEqual(await (await routes.request('/chats/chat/messages')).json(), [message]);

  const restored = await routes.request('/chats/chat', chatPatch('{"archived":false}'));
  assert.equal(restored.status, 200);
  assert.partialDeepStrictEqual(await restored.json(), { archivedAt: null, title: 'New title' });
  assert.deepEqual(await (await routes.request('/chats/chat/messages')).json(), [message]);

  for (const body of ['{', '{}', '{"title":" "}', '{"archived":"true"}', '{"title":"Other","unknown":true}']) {
    const invalid = await routes.request('/chats/chat', chatPatch(body));
    assert.equal(invalid.status, 400, body);
  }
  assert.equal((await chats.getChat('chat'))?.title, 'New title');
  assert.equal((await routes.request('/chats/missing', chatPatch('{"archived":true}'))).status, 404);
});

test('regeneration sends the full conversation text in order and persists the returned title', async () => {
  const chats = createChatRepository(openDatabase(':memory:'));
  const toolPart = { type: 'tool-lookup', toolCallId: 'call-1', state: 'output-available', input: 'private input', output: 'private output' } satisfies UIMessage['parts'][number];
  await chats.saveMessages('no-text', [{ id: 'a1', role: 'assistant', parts: [toolPart] }]);
  await chats.saveMessages('chat', [
    { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'Hello' }] },
    { id: 'a1', role: 'assistant', parts: [{ type: 'text', text: 'Hola' }] },
    { id: 'u2', role: 'user', parts: [{ type: 'text', text: 'Revisemos' }, { type: 'text', text: 'la migración de SQLite' }] },
    { id: 'a2', role: 'assistant', parts: [toolPart, { type: 'reasoning', text: 'Private reasoning' }, { type: 'text', text: 'Hay que conservar el historial.' }] },
  ]);
  const routes = chatRoutes(titleTestAgent(Promise.resolve()), chats, async ({ transcript }) => {
    assert.equal(transcript, [
      'user: Hello',
      'assistant: Hola',
      'user: Revisemos la migración de SQLite',
      'assistant: Hay que conservar el historial.',
    ].join('\n'));
    return 'Migración de SQLite';
  });

  const response = await routes.request('/chats/chat/title/regenerate', { method: 'POST' });
  assert.equal(response.status, 200);
  assert.partialDeepStrictEqual(await response.json(), { title: 'Migración de SQLite' });
  assert.equal((await chats.getChat('chat'))?.title, 'Migración de SQLite');
  assert.equal((await routes.request('/chats/no-text/title/regenerate', { method: 'POST' })).status, 409);
  assert.equal((await routes.request('/chats/missing/title/regenerate', { method: 'POST' })).status, 404);
});

for (const initial of [true, false]) {
  test(`a manual title wins over pending ${initial ? 'initial generation' : 'regeneration'}`, { timeout: 3000 }, async () => {
    const chats = createChatRepository(openDatabase(':memory:'));
    if (!initial) await chats.saveMessages('chat', [{ id: 'user', role: 'user', parts: [{ type: 'text', text: 'Hi there' }] }]);
    const started = deferred<void>();
    const result = deferred<string>();
    const routes = chatRoutes(titleTestAgent(Promise.resolve()), chats, async () => {
      started.resolve();
      return result.promise;
    });

    const generating = initial
      ? routes.request('/chat', titleRequest())
      : routes.request('/chats/chat/title/regenerate', { method: 'POST' });
    await started.promise;
    const manualTitle = 'My manual title';
    const rename = await routes.request('/chats/chat', chatPatch(JSON.stringify({ title: manualTitle })));
    assert.equal(rename.status, 200);
    result.resolve('Generated title');
    const response = await generating;
    if (initial) assert.ok(!(await response.text()).includes('data-chat-title'));
    else assert.equal(response.status, 409);
    assert.equal((await chats.getChat('chat'))?.title, manualTitle);
  });
}

for (const titleFirst of [true, false]) {
  test(`title is persisted and delivered when ${titleFirst ? 'title' : 'answer'} finishes first`, { timeout: 3000 }, async () => {
    const answer = deferred<void>();
    const title = deferred<string>();
    const chats = createChatRepository(openDatabase(':memory:'));
    let titleCalls = 0;
    const routes = chatRoutes(titleTestAgent(answer.promise), chats, async ({ transcript }) => {
      titleCalls++;
      assert.equal(transcript, 'user: Hi there');
      return title.promise;
    });
    const response = await routes.request('/chat', titleRequest());
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let received = '';
    const readUntil = async (marker: string) => {
      while (!received.includes(marker)) {
        const next = await reader.read();
        assert.equal(next.done, false, `stream closed before ${marker}`);
        received += decoder.decode(next.value, { stream: true });
      }
    };
    // Real tokens arrive while both the answer and title are still pending.
    await readUntil('"delta":"Hello"');
    assert.equal((await chats.getChat('chat'))?.title, 'Hi there');
    assert.ok(!received.includes('data-chat-title'));
    if (titleFirst) {
      title.resolve('Friendly greeting');
      await readUntil('data-chat-title');
      assert.ok(!received.includes('"type":"finish"'));
      answer.resolve();
    } else {
      answer.resolve();
      await readUntil('"type":"finish"');
      assert.ok(!received.includes('data-chat-title'));
      title.resolve('Friendly greeting');
      await readUntil('data-chat-title');
    }
    assert.equal((await chats.getChat('chat'))?.title, 'Friendly greeting', 'saved before notification');
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      received += decoder.decode(next.value, { stream: true });
    }
    assert.ok(received.includes('"data":{"chatId":"chat","title":"Friendly greeting"},"transient":true'));
    const history = await chats.loadMessages('chat');
    assert.equal(history.length, 2);
    assert.ok(history[1]?.parts.some((part) => part.type === 'text' && part.text === 'Hello'));
    assert.ok(history.every((message) => message.parts.every((part) => part.type !== 'data-chat-title')));
    const nextTurn = await routes.request('/chat', titleRequest('user-2'));
    assert.ok(!(await nextTurn.text()).includes('data-chat-title'));
    assert.equal(titleCalls, 1, 'later messages do not regenerate the title');
  });
}

for (const failure of ['generation', 'persistence']) {
  test(`title ${failure} failure keeps the provisional title and assistant response`, async (t) => {
    t.mock.method(console, 'error', () => {});
    const chats = createChatRepository(openDatabase(':memory:'));
    if (failure === 'persistence') t.mock.method(chats, 'setTitleIfUnchanged', async () => { throw new Error('DB unavailable'); });
    const routes = chatRoutes(titleTestAgent(Promise.resolve()), chats, async () => {
      if (failure === 'generation') throw new Error('Provider unavailable');
      return 'Friendly greeting';
    });
    const response = await routes.request('/chat', titleRequest());
    const stream = await response.text();
    assert.ok(stream.includes('"delta":"Hello"'));
    assert.ok(!stream.includes('data-chat-title'));
    assert.ok(!stream.includes('"type":"error"'));
    assert.equal((await chats.getChat('chat'))?.title, 'Hi there');
    assert.equal((await chats.loadMessages('chat')).length, 2);
  });
}

test('chat stream delivers model, effort and Gateway cost to the message', async () => {
  const agent = new ToolLoopAgent({
    model: new MockLanguageModelV4({
      doStream: async () => ({
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: 'stream-start', warnings: [] });
            controller.enqueue({ type: 'text-start', id: 'text' });
            controller.enqueue({ type: 'text-delta', id: 'text', delta: 'Hello' });
            controller.enqueue({ type: 'text-end', id: 'text' });
            controller.enqueue({
              type: 'finish', finishReason: { unified: 'stop', raw: 'stop' },
              usage: {
                inputTokens: { total: 1000, noCache: 100, cacheRead: 600, cacheWrite: 300 },
                outputTokens: { total: 200, text: 150, reasoning: 50 },
              },
              providerMetadata: { gateway: { cost: '0.123' } },
            });
            controller.close();
          },
        }),
      }),
    }),
    callOptionsSchema: z.object({ model: z.string(), effort: z.enum(EFFORTS) }),
  });
  const response = await chatRoutes(agent, createChatRepository(openDatabase(':memory:')), keepMessageTitle).request('/chat', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chatId: 'chat', type: 'user-message', message: { id: 'user', parts: [{ type: 'text', text: 'Hi' }] },
      model: DEFAULT_MODEL.id, effort: DEFAULT_MODEL.defaultEffort, permissionMode: PERMISSION_MODES[0],
    }),
  });
  assert.equal(response.status, 200);
  const stream = await response.text();
  assert.ok(stream.includes(`"model":"${DEFAULT_MODEL.id}"`));
  assert.ok(stream.includes('"costUsd":0.123'));
  assert.ok(stream.includes('"costSource":"gateway"'));
  assert.ok(stream.includes('"cacheWriteTokens":300'));
  assert.ok(stream.includes('"steps":1'));
});

test('tool round trips sum independent call costs while token totals are not summed twice', async () => {
  const model = new MockLanguageModelV4({
    doStream: async () => {
      const first = model.doStreamCalls.length === 1;
      return {
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: 'stream-start', warnings: [] });
            if (first) {
              controller.enqueue({ type: 'tool-call', toolCallId: 'lookup-1', toolName: 'lookup', input: '{}' });
            } else {
              controller.enqueue({ type: 'text-start', id: 'answer' });
              controller.enqueue({ type: 'text-delta', id: 'answer', delta: 'Found it' });
              controller.enqueue({ type: 'text-end', id: 'answer' });
            }
            controller.enqueue({
              type: 'finish',
              finishReason: { unified: first ? 'tool-calls' : 'stop', raw: undefined },
              usage: {
                inputTokens: { total: first ? 1000 : 1300, noCache: first ? 1000 : 1300, cacheRead: 0, cacheWrite: 0 },
                outputTokens: { total: first ? 20 : 50, text: first ? 20 : 50, reasoning: 0 },
              },
              providerMetadata: { gateway: { cost: first ? '0.01' : '0.02' } },
            });
            controller.close();
          },
        }),
      };
    },
  });
  const agent = new ToolLoopAgent({
    model,
    tools: { lookup: { inputSchema: z.object({}), execute: async () => 'A result' } },
    callOptionsSchema: z.object({ model: z.string(), effort: z.enum(EFFORTS) }),
  });
  const response = await chatRoutes(agent, createChatRepository(openDatabase(':memory:')), keepMessageTitle).request('/chat', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chatId: 'chat', type: 'user-message', message: { id: 'user', parts: [{ type: 'text', text: 'Look it up' }] },
      model: DEFAULT_MODEL.id, effort: DEFAULT_MODEL.defaultEffort, permissionMode: PERMISSION_MODES[0],
    }),
  });
  const stream = await response.text();
  assert.equal(model.doStreamCalls.length, 2);
  assert.ok(stream.includes('"costUsd":0.03'));
  assert.ok(stream.includes('"inputTokens":2300'));
  assert.ok(stream.includes('"outputTokens":70'));
  assert.ok(stream.includes('"steps":2'));
  assert.ok(stream.includes('"costSource":"gateway"'));
  assert.ok(model.doStreamCalls[1]?.prompt.some((message) => message.role === 'tool'));
  const metadataEvent = z.object({
    type: z.literal('message-metadata'),
    messageMetadata: z.object({ stepUsage: z.array(z.object({
      finishReason: z.string(),
      usage: z.object({ inputTokens: z.number(), outputTokens: z.number(), costUsd: z.number() }),
    })) }),
  });
  const completedSteps = stream.split('\n')
    .filter((line) => line.startsWith('data: ') && line !== 'data: [DONE]')
    .map((line) => metadataEvent.safeParse(JSON.parse(line.slice(6))));
  const snapshots = completedSteps.flatMap((event) => event.success ? [event.data.messageMetadata.stepUsage] : []);
  // Each finish-step reaches the client with its own usage before the next call finishes.
  assert.deepEqual(snapshots.map((steps) => steps.length), [1, 2]);
  assert.deepEqual(snapshots[1], [
    { finishReason: 'tool-calls', usage: { inputTokens: 1000, outputTokens: 20, costUsd: 0.01 } },
    { finishReason: 'stop', usage: { inputTokens: 1300, outputTokens: 50, costUsd: 0.02 } },
  ]);
  assert.equal(stream.match(/"type":"finish-step"/g)?.length, 2);
});

test('a paused approval is stored, answered by id, and the same assistant message is continued', async () => {
  const model = new MockLanguageModelV4({
    doStream: async () => {
      const first = model.doStreamCalls.length === 1;
      return {
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: 'stream-start', warnings: [] });
            if (first) {
              controller.enqueue({ type: 'tool-call', toolCallId: 'lookup-1', toolName: 'lookup', input: '{}' });
            } else {
              controller.enqueue({ type: 'text-start', id: 'answer' });
              controller.enqueue({ type: 'text-delta', id: 'answer', delta: 'Found it' });
              controller.enqueue({ type: 'text-end', id: 'answer' });
            }
            controller.enqueue({
              type: 'finish', finishReason: { unified: first ? 'tool-calls' : 'stop', raw: undefined },
              usage: {
                inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
                outputTokens: { total: 5, text: 5, reasoning: 0 },
              },
            });
            controller.close();
          },
        }),
      };
    },
  });
  const agent = new ToolLoopAgent({
    model,
    tools: { lookup: { inputSchema: z.object({}), execute: async () => 'A result' } },
    toolApproval: { lookup: 'user-approval' },
    callOptionsSchema: z.object({ model: z.string(), effort: z.enum(EFFORTS) }),
  });
  const routes = chatRoutes(agent, createChatRepository(openDatabase(':memory:')), keepMessageTitle);
  const settings = { chatId: 'chat', model: DEFAULT_MODEL.id, effort: DEFAULT_MODEL.defaultEffort, permissionMode: PERMISSION_MODES[0] };
  const post = (body: object) => routes.request('/chat', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...settings, ...body }),
  });
  const stored = async () => (await (await routes.request('/chats/chat/messages')).json()) as UIMessage[];

  await (await post({ type: 'user-message', message: { id: 'u1', parts: [{ type: 'text', text: 'Look it up' }] } })).text();
  const [, paused] = await stored();
  const tool = paused?.parts.find(isToolUIPart);
  assert.equal(tool?.state, 'approval-requested');
  assert.ok(paused?.id, 'the assistant message gets a server id');

  const blocked = await post({ type: 'user-message', message: { id: 'u2', parts: [{ type: 'text', text: 'hello?' }] } });
  assert.equal(blocked.status, 409);

  const answer = { type: 'tool-approvals', approvals: [{ approvalId: tool!.approval!.id, approved: true }] };
  const approved = await post(answer);
  assert.equal(approved.status, 200);
  // onEnd saves the response once the stream has been read to the end.
  await approved.text();
  const history = await stored();
  assert.deepEqual(history.map((m) => m.id), ['u1', paused!.id], 'continued in place, not appended');
  const done = history[1]!.parts;
  assert.equal(done.find(isToolUIPart)?.state, 'output-available');
  assert.ok(done.some((part) => part.type === 'text' && part.text === 'Found it'));

  assert.equal((await post(answer)).status, 409, 'an approval can be answered once');
  assert.equal((await routes.request('/chats/missing/messages')).status, 404);
  const [listed] = (await (await routes.request('/chats')).json()) as { id: string; title: string }[];
  assert.deepEqual([listed?.id, listed?.title], ['chat', 'Look it up'], 'titled after its first message');
});
