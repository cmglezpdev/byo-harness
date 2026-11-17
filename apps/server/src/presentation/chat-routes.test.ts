import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isToolUIPart, ToolLoopAgent, type UIMessage } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { z } from 'zod';
import { DEFAULT_MODEL, EFFORTS } from '../domain/models.ts';
import { PERMISSION_MODES } from '../domain/permissions.ts';
import { createChatRepository } from '../infrastructure/db/chat-repository.ts';
import { openDatabase } from '../infrastructure/db/client.ts';
import { chatRoutes } from './chat-routes.ts';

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
  const response = await chatRoutes(agent, createChatRepository(openDatabase(':memory:'))).request('/chat', {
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
  const response = await chatRoutes(agent, createChatRepository(openDatabase(':memory:'))).request('/chat', {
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
  const routes = chatRoutes(agent, createChatRepository(openDatabase(':memory:')));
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
