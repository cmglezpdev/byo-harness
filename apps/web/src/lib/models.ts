import { useEffect, useState } from 'react'
import type { FinishReason, UIMessage } from 'ai'

// Mirrors apps/server/src/domain. Duplicated on purpose until there's a shared package.
export type Effort = 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max'

export interface ModelInfo {
  id: string
  label: string
  provider: string
  efforts: Effort[]
  defaultEffort: Effort
  price: { input: number; output: number; cacheRead: number; cacheWrite?: number }
  contextWindow: number
}

export interface ModelChoice {
  model: string
  effort: Effort
}

export interface TurnUsage {
  inputTokens: number
  noCacheTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  outputTokens: number
  reasoningTokens: number
  costUsd: number
  costSource: 'gateway' | 'estimated' | 'mixed'
  steps: number
}

/** start adds model/effort, finish-step adds stepUsage, finish adds total usage. */
export interface ChatMetadata {
  model?: string
  effort?: Effort
  usage?: TurnUsage
  stepUsage?: { finishReason: FinishReason; usage: TurnUsage }[]
}

export type ChatData = {
  'chat-title': { chatId: string; title: string }
}

export type ChatMessage = UIMessage<ChatMetadata, ChatData>

export type ModelHandoff = { from: string; to: string }

export function getChatModelHistory(messages: ChatMessage[]) {
  let latest: { model: string; effort?: Effort } | undefined
  const handoffs = new Map<string, ModelHandoff>()

  for (const [index, message] of messages.entries()) {
    if (message.role !== 'assistant' || !message.metadata?.model) continue
    const { model, effort } = message.metadata
    if (latest && latest.model !== model) {
      const previous = messages[index - 1]
      const turnStart = previous?.role === 'user' ? previous : message
      handoffs.set(turnStart.id, { from: latest.model, to: model })
    }
    latest = { model, effort }
  }

  return { latest, handoffs }
}

export function modelEffort(model: ModelInfo, effort?: Effort): Effort {
  return effort && model.efforts.includes(effort) ? effort : model.defaultEffort
}

export function useModels() {
  const [models, setModels] = useState<ModelInfo[]>([])
  const [error, setError] = useState<string>()

  useEffect(() => {
    fetch('/api/models')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`GET /api/models: ${res.status}`))))
      .then(setModels)
      .catch((e: Error) => setError(e.message))
  }, [])

  return { models, error }
}
