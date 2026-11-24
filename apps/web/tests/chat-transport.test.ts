import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { UIMessage } from 'ai'
import { toChatAction } from '../src/api/chat-transport.ts'

const user: UIMessage = { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'hi' }] }

test('a new user message is sent alone, without the history', () => {
  const earlier: UIMessage = { id: 'a0', role: 'assistant', parts: [{ type: 'text', text: 'hello' }] }
  assert.deepEqual(toChatAction([earlier, user], 'submit-message'), {
    type: 'user-message',
    message: { id: 'u1', parts: user.parts },
  })
})

test('answered approvals are sent as ids and answers only', () => {
  const assistant: UIMessage = {
    id: 'a1', role: 'assistant',
    parts: [
      { type: 'tool-bash', toolCallId: 'c0', state: 'output-available', input: {}, output: 'done' },
      { type: 'tool-bash', toolCallId: 'c1', state: 'approval-responded', input: { command: 'ls' },
        approval: { id: 'ap1', approved: true } },
      { type: 'dynamic-tool', toolName: 'write_file', toolCallId: 'c2', state: 'approval-responded', input: {},
        approval: { id: 'ap2', approved: false, reason: 'no' } },
    ],
  }
  assert.deepEqual(toChatAction([user, assistant], 'submit-message'), {
    type: 'tool-approvals',
    approvals: [
      { approvalId: 'ap1', approved: true, reason: undefined },
      { approvalId: 'ap2', approved: false, reason: 'no' },
    ],
  })
})

test('regenerate and an assistant message with nothing answered are refused', () => {
  assert.throws(() => toChatAction([user], 'regenerate-message'), /not supported/)
  const plain: UIMessage = { id: 'a1', role: 'assistant', parts: [{ type: 'text', text: 'ok' }] }
  assert.throws(() => toChatAction([user, plain], 'submit-message'), /Nothing to send/)
})
