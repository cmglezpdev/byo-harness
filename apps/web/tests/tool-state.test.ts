import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lastAssistantMessageIsCompleteWithApprovalResponses, type UIMessage } from 'ai'
import { toolState, type ToolPart } from '../src/lib/tool-state.ts'

const approved: ToolPart = {
  type: 'dynamic-tool', toolName: 'read_file', toolCallId: 'read-1',
  input: { path: 'example.ts' }, state: 'approval-responded',
  approval: { id: 'approval-1', approved: true },
}

test('approving one of several permissions waits without reporting an interruption', () => {
  const pending: ToolPart = {
    ...approved, toolCallId: 'read-2', state: 'approval-requested',
    approval: { id: 'approval-2' },
  }
  const messages: UIMessage[] = [{ id: 'assistant', role: 'assistant', parts: [approved, pending] }]
  assert.equal(lastAssistantMessageIsCompleteWithApprovalResponses({ messages }), false)
  assert.equal(toolState(approved, 'ready'), 'approved')
  assert.equal(toolState(pending, 'ready'), 'approval')
})

test('the approved tool runs when the continuation is submitted, before streaming starts', () => {
  assert.equal(toolState(approved, 'submitted'), 'running')
  assert.equal(toolState(approved, 'streaming'), 'running')
})

test('tool results, denials and real incomplete calls keep their states', () => {
  assert.equal(toolState({ ...approved, state: 'output-available', output: 'contents' }, 'ready'), 'completed')
  assert.equal(toolState({ ...approved, state: 'output-available', output: { isError: true } }, 'ready'), 'error')
  assert.equal(toolState({ ...approved, state: 'output-error', errorText: 'Failed to read' }, 'ready'), 'error')
  assert.equal(toolState({ ...approved, approval: { id: 'approval-1', approved: false } }, 'ready'), 'denied')
  assert.equal(toolState({ ...approved, state: 'output-denied' }, 'ready'), 'denied')
  assert.equal(toolState({ ...approved, state: 'input-available' }, 'ready'), 'interrupted')
})
