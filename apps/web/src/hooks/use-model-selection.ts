import { useState } from 'react'
import { getChatModelHistory, modelEffort } from '@/lib/models'
import type { ChatMessage, ModelChoice, ModelInfo, PermissionMode } from '@/lib/types'

export function useModelSelection({ chatId, models, messages, permissionMode, busy }: {
  chatId: string
  models: ModelInfo[]
  messages: ChatMessage[]
  permissionMode: PermissionMode
  busy: boolean
}) {
  const [selection, setSelection] = useState<{ chatId: string; choice: ModelChoice } | null>(null)
  const selected = selection?.chatId === chatId ? selection.choice : undefined
  if (selection && !selected) setSelection(null)

  const { latest, handoffs } = getChatModelHistory(messages)
  const choice = selected ?? latest
  const current = models.find((model) => model.id === choice?.model) ?? models[0]
  const effort = current && modelEffort(current, choice?.model === current.id ? choice?.effort : undefined)
  const lastModel = models.find((model) => model.id === latest?.model)
  const sendBody = current && effort ? { model: current.id, effort, permissionMode } : undefined

  return {
    current,
    effort,
    handoffs,
    select: (next: ModelChoice) => setSelection({ chatId, choice: next }),
    sendBody,
    approvalBody: lastModel
      ? { model: lastModel.id, effort: modelEffort(lastModel, latest?.effort), permissionMode }
      : sendBody,
    pendingHandoff: !busy && latest && current && latest.model !== current.id
      ? { from: latest.model, to: current.id }
      : undefined,
  }
}
