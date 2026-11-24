import { DefaultChatTransport, isToolUIPart, type UIMessage } from 'ai'
import { loggingFetch } from '../lib/event-log.ts'

export type ChatAction =
  | { type: 'user-message'; message: { id: string; parts: UIMessage['parts'] } }
  | { type: 'tool-approvals'; approvals: { approvalId: string; approved: boolean; reason?: string }[] }

export function toChatAction(messages: UIMessage[], trigger: 'submit-message' | 'regenerate-message'): ChatAction {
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

export function createChatTransport<M extends UIMessage>() {
  return new DefaultChatTransport<M>({
    resumeStreamIsReplay: true,
    fetch: loggingFetch,
    prepareSendMessagesRequest: ({ id, messages, body, trigger }) => ({
      body: { ...body, chatId: id, ...toChatAction(messages, trigger) },
    }),
  })
}
