import { useChat } from '@ai-sdk/react'
import { isToolUIPart, lastAssistantMessageIsCompleteWithApprovalResponses } from 'ai'
import { ArrowUpIcon, BracesIcon, SquareIcon } from 'lucide-react'
import { useState, type FormEvent, type KeyboardEvent } from 'react'
import { Streamdown } from 'streamdown'
import { calculateContext, ContextRing } from '@/components/context-ring'
import { DevPanel, useDevPanel } from '@/components/dev-panel'
import { ModelPicker, useModelChoice } from '@/components/model-picker'
import { PermissionPicker } from '@/components/permission-picker'
import { ReasoningBlock } from '@/components/reasoning-block'
import { ThemeToggle } from '@/components/theme-toggle'
import { ToolCall } from '@/components/tool-call'
import { UsageFooter } from '@/components/usage-footer'
import { Button } from '@/components/ui/button'
import { Bubble, BubbleContent } from '@/components/ui/bubble'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from '@/components/ui/input-group'
import { Message, MessageContent } from '@/components/ui/message'
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from '@/components/ui/message-scroller'
import { useModels, type ChatMessage } from '@/lib/models'
import { createLoggingTransport } from '@/lib/event-log'
import { usePermissionMode } from '@/lib/permissions'

// useChat POSTs to /api/chat by default; Vite proxies /api to the Hono server.
// No persistence: reloading the page starts a new chat.
// Module-level so useChat keeps one transport across renders; it also feeds the dev panel's event log.
const transport = createLoggingTransport<ChatMessage>()

export default function App() {
  const { models, error: modelsError } = useModels()
  const { current, effort, setChoice } = useModelChoice(models)
  const [permissionMode, setPermissionMode] = usePermissionMode()
  const { messages, sendMessage, addToolApprovalResponse, status, stop, error } = useChat<ChatMessage>({
    transport,
    // Once every pending approval in the last message is answered, resend so the agent continues.
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
  })
  const requestBody = current && effort ? { model: current.id, effort, permissionMode } : undefined
  const [input, setInput] = useState('')
  const [devOpen, toggleDev] = useDevPanel()
  const busy = status === 'submitted' || status === 'streaming'

  function submit(e?: FormEvent) {
    e?.preventDefault()
    const text = input.trim()
    if (!text || busy || !requestBody) return
    // Sent per request, so you can switch model mid-conversation.
    sendMessage({ text }, { body: requestBody })
    setInput('')
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) submit(e)
  }

  const composer = (
    <form onSubmit={submit}>
      <InputGroup>
        <InputGroupTextarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Message…"
          autoFocus
        />
        <InputGroupAddon align="block-end" className="justify-end gap-1">
          {current && (
            <ContextRing usedTokens={calculateContext(messages)} maxTokens={current.contextWindow} />
          )}
          {current && effort && (
            <ModelPicker
              models={models}
              current={current}
              effort={effort}
              onChange={setChoice}
              footer={<PermissionPicker mode={permissionMode} onChange={setPermissionMode} />}
            />
          )}
          {busy ? (
            <InputGroupButton size="icon-sm" variant="default" onClick={() => stop()} aria-label="Stop">
              <SquareIcon />
            </InputGroupButton>
          ) : (
            <InputGroupButton
              size="icon-sm"
              variant="default"
              type="submit"
              disabled={!input.trim() || !current}
              aria-label="Send"
            >
              <ArrowUpIcon />
            </InputGroupButton>
          )}
        </InputGroupAddon>
      </InputGroup>
    </form>
  )
  return (
    <div className="flex h-dvh">
      <main className="mx-auto flex h-full w-full min-w-0 max-w-3xl flex-col gap-4 p-4">
        <header className="flex items-center justify-between">
          <span className="text-sm font-medium">byo-harness</span>
          <div className="flex items-center gap-1">
            <Button
              variant={devOpen ? 'secondary' : 'ghost'}
              size="icon-sm"
              onClick={toggleDev}
              aria-label="Toggle dev panel"
              aria-pressed={devOpen}
            >
              <BracesIcon />
            </Button>
            <ThemeToggle />
          </div>
        </header>

        {messages.length === 0 ? (
          // Empty chat: the composer sits in the middle, like a start page.
          <section className="flex flex-1 flex-col items-center justify-center gap-6 pb-[10vh]">
            <h1 className="text-center text-3xl font-semibold tracking-tight">What should we try?</h1>
            <div className="w-full">{composer}</div>
            {modelsError && <p className="text-sm text-destructive">{modelsError}</p>}
          </section>
        ) : (
          <>
            <MessageScrollerProvider autoScroll>
              <MessageScroller className="flex-1">
                <MessageScrollerViewport>
                  <MessageScrollerContent className="py-4">
                    {messages.map((message, i) => {
                      const isLast = i === messages.length - 1
                      const streaming = isLast && status === 'streaming'
                      return (
                        <MessageScrollerItem key={message.id} messageId={message.id} scrollAnchor={isLast}>
                          {message.role === 'user' ? (
                            <Message align="end">
                              <MessageContent>
                                <Bubble align="end" variant="muted">
                                  <BubbleContent className="whitespace-pre-wrap">
                                    {message.parts.map((p) => (p.type === 'text' ? p.text : '')).join('')}
                                  </BubbleContent>
                                </Bubble>
                              </MessageContent>
                            </Message>
                          ) : (
                            <Message>
                              <MessageContent>
                                {message.parts.map((part, j) => {
                                  if (isToolUIPart(part)) {
                                    return <ToolCall
                                        key={part.toolCallId}
                                        part={part}
                                        status={isLast ? status : 'ready'}
                                        // The automatic resend needs the same body as sendMessage.
                                        onApprovalResponse={(response) =>
                                          addToolApprovalResponse({ ...response, options: { body: requestBody } })
                                        }
                                      />
                                  }
                                  if (part.type === 'reasoning') {
                                    return (
                                      <ReasoningBlock
                                        key={j}
                                        text={part.text}
                                        streaming={streaming && part.state === 'streaming'}
                                      />
                                    )
                                  }
                                  if (part.type === 'text') {
                                    return (
                                      <Streamdown key={j} isAnimating={streaming && part.state === 'streaming'}>
                                        {part.text}
                                      </Streamdown>
                                    )
                                  }
                                  return null
                                })}

                                {!streaming && (
                                  <UsageFooter metadata={message.metadata} models={models} />
                                )}
                              </MessageContent>
                            </Message>
                          )}
                        </MessageScrollerItem>
                      )
                    })}
                    {status === 'submitted' && <p className="text-sm text-muted-foreground">Thinking…</p>}
                    {error && <p className="text-sm text-destructive">{error.message}</p>}
                    {modelsError && <p className="text-sm text-destructive">{modelsError}</p>}
                  </MessageScrollerContent>
                </MessageScrollerViewport>
                <MessageScrollerButton />
              </MessageScroller>
            </MessageScrollerProvider>

            {composer}
          </>
        )}
      </main>
      {devOpen && <DevPanel messages={messages} status={status} onClose={toggleDev} />}
    </div>
  )
}
