import { isToolUIPart, type UIMessage } from 'ai'

// What POST /api/chat receives. The client never sends the history: the server loads it from
// the database and applies only the change named here.
export type ChatAction =
  | { type: 'user-message'; message: { id: string; parts: UIMessage['parts'] } }
  | { type: 'tool-approvals'; approvals: { approvalId: string; approved: boolean; reason?: string }[] }

/**
 * Reads what changed from the end of useChat's local message list: a new user message, or the
 * approval answers in the last assistant message (sendAutomaticallyWhen sends once all are answered).
 */
export function toChatAction(
  messages: UIMessage[],
  trigger: 'submit-message' | 'regenerate-message',
): ChatAction {
  if (trigger === 'regenerate-message') throw new Error('Regenerating a response is not supported yet.')

  const last = messages.at(-1)
  if (last?.role === 'user') {
    return { type: 'user-message', message: { id: last.id, parts: last.parts } }
  }
  if (last?.role === 'assistant') {
    const approvals = last.parts.flatMap((part) =>
      isToolUIPart(part) && part.state === 'approval-responded' && !part.approval.isAutomatic
        ? [{ approvalId: part.approval.id, approved: part.approval.approved, reason: part.approval.reason }]
        : [],
    )
    if (approvals.length > 0) return { type: 'tool-approvals', approvals }
  }
  throw new Error('Nothing to send: the last message is neither a user message nor answered approvals.')
}
