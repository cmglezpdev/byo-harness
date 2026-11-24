import type { ChatMessage, Effort, ModelHandoff, ModelInfo } from './types.ts'

export const EFFORT_LABELS: Record<Effort, string> = {
  none: 'None',
  minimal: 'Minimal',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'Extra High',
  max: 'Max',
}

export function modelEffort(model: ModelInfo, effort?: Effort): Effort {
  return effort && model.efforts.includes(effort) ? effort : model.defaultEffort
}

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

export function contextTokens(messages: ChatMessage[]) {
  const last = messages.findLast((m) => m.metadata?.stepUsage?.length)?.metadata?.stepUsage?.at(-1)?.usage
  return last && last.inputTokens + last.outputTokens
}
