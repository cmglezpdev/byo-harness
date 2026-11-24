import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getChatModelHistory } from '../src/lib/models.ts'
import type { ChatMessage, ChatMetadata } from '../src/lib/types.ts'

function user(id: string): ChatMessage {
  return { id, role: 'user', parts: [] }
}

function assistant(id: string, metadata?: ChatMetadata): ChatMessage {
  return { id, role: 'assistant', parts: [], metadata }
}

test('the picker can restore the latest recorded model and effort after an unanswered turn', () => {
  const qwen = { model: 'alibaba/qwen3.8-flash', effort: 'medium' } satisfies ChatMetadata
  const { latest, handoffs } = getChatModelHistory([
    user('first'),
    assistant('answer', qwen),
    user('unanswered'),
  ])

  assert.deepEqual(latest, qwen)
  assert.equal(handoffs.size, 0)
})

test('only model changes produce a divider, before the prompt for the new model', () => {
  const { latest, handoffs } = getChatModelHistory([
    user('first'),
    assistant('answer', { model: 'model-a', effort: 'low' }),
    user('effort-change'),
    assistant('same-model', { model: 'model-a', effort: 'high' }),
    user('old-prompt'),
    assistant('old-answer'),
    user('model-change'),
    assistant('different-model', { model: 'model-b', effort: 'low' }),
    user('return-to-first'),
    assistant('first-again', { model: 'model-a', effort: 'medium' }),
  ])

  assert.deepEqual(latest, { model: 'model-a', effort: 'medium' })
  assert.deepEqual([...handoffs], [
    ['model-change', { from: 'model-a', to: 'model-b' }],
    ['return-to-first', { from: 'model-b', to: 'model-a' }],
  ])
})
