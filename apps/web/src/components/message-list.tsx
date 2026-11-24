import type { ChatStatus } from 'ai'
import { BrainIcon } from 'lucide-react'
import { AssistantResponse } from '@/components/assistant-response'
import { ContextHandoff } from '@/components/context-handoff'
import type { ApprovalResponse } from '@/components/tool-call'
import { UsageFooter } from '@/components/usage-footer'
import { Bubble, BubbleContent } from '@/components/ui/bubble'
import { Message, MessageContent } from '@/components/ui/message'
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from '@/components/ui/message-scroller'
import type { ChatMessage, ModelHandoff, ModelInfo } from '@/lib/types'

const messageText = (message: ChatMessage) =>
  message.parts.map((part) => (part.type === 'text' ? part.text : '')).join('')

export function MessageList({ messages, status, models, handoffs, errors, onApprovalResponse }: {
  messages: ChatMessage[]
  status: ChatStatus
  models: ModelInfo[]
  handoffs: Map<string, ModelHandoff>
  errors: (string | undefined)[]
  onApprovalResponse: (response: ApprovalResponse) => void
}) {
  return (
    <MessageScrollerProvider autoScroll>
      <MessageScroller className="flex-1">
        <MessageScrollerViewport>
          <MessageScrollerContent className="py-4 pr-4">
            {messages.map((message, i) => {
              const isLast = i === messages.length - 1
              const handoff = handoffs.get(message.id)
              return (
                <MessageScrollerItem key={message.id} messageId={message.id} scrollAnchor={isLast}>
                  {handoff && (
                    <div className="mb-4">
                      <ContextHandoff handoff={handoff} models={models} />
                    </div>
                  )}
                  {message.role === 'user' ? (
                    <Message align="end">
                      <MessageContent>
                        <Bubble align="end" variant="muted">
                          <BubbleContent className="whitespace-pre-wrap">{messageText(message)}</BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  ) : (
                    <Message>
                      <MessageContent>
                        <AssistantResponse
                          message={message}
                          status={isLast ? status : 'ready'}
                          onApprovalResponse={onApprovalResponse}
                        />
                        {!(isLast && status === 'streaming') && (
                          <UsageFooter metadata={message.metadata} models={models} />
                        )}
                      </MessageContent>
                    </Message>
                  )}
                </MessageScrollerItem>
              )
            })}
            {status === 'submitted' && (
              <p role="status" title="Thinking…" className="text-sm text-muted-foreground">
                <BrainIcon aria-hidden="true" className="size-4" />
                <span className="sr-only">Thinking…</span>
              </p>
            )}
            {errors.map((error) => error && <p key={error} className="text-sm text-destructive">{error}</p>)}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton />
      </MessageScroller>
    </MessageScrollerProvider>
  )
}
