import { useChat } from '@ai-sdk/react'
import { lastAssistantMessageIsCompleteWithApprovalResponses } from 'ai'
import { ArrowUpIcon, BracesIcon, BrainIcon, PanelLeftIcon, SquarePenIcon, SquareIcon } from 'lucide-react'
import { useState, type KeyboardEvent, type SubmitEvent } from 'react'
import { AssistantResponse } from '@/components/assistant-response'
import { ChatSidebar, useChatSidebar } from '@/components/chat-sidebar'
import { ContextHandoff } from '@/components/context-handoff'
import { calculateContext, ContextRing } from '@/components/context-ring'
import { DevPanel, useDevPanel } from '@/components/dev-panel'
import { ModelPicker } from '@/components/model-picker'
import { PermissionPicker } from '@/components/permission-picker'
import { ThemeToggle } from '@/components/theme-toggle'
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
import { useChatList } from '@/lib/chat-list'
import { useChatHistory, useChatSession } from '@/lib/chat-session'
import { getChatModelHistory, modelEffort, useModels, type ChatMessage, type ModelChoice } from '@/lib/models'
import { createLoggingTransport } from '@/lib/event-log'
import { usePermissionMode } from '@/lib/permissions'

// useChat POSTs to /api/chat by default; Vite proxies /api to the Hono server.
// Module-level so useChat keeps one transport across renders; it also feeds the dev panel's event log.
const transport = createLoggingTransport<ChatMessage>()

export default function App() {
  const { models, error: modelsError } = useModels()
  const [permissionMode, setPermissionMode] = usePermissionMode()
  const session = useChatSession()
  const chatList = useChatList()
  const [sidebarOpen, toggleSidebar] = useChatSidebar()
  // A new id makes useChat start a fresh Chat (and stop the old one's stream).
  const { messages, setMessages, sendMessage, addToolApprovalResponse, status, stop, error } = useChat<ChatMessage>({
    id: session.id,
    transport,
    resume: true, // Resume the chat when the page is reloaded
    // Once every pending approval in the last message is answered, resend so the agent continues.
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
    onData: (part) => {
      if (part.type === 'data-chat-title') void chatList.refresh()
    },
    // The server saved the turn by now: a new chat shows up, an active one moves to the top.
    onFinish: () => void chatList.refresh(),
  })
  const [input, setInput] = useState('')
  const [devOpen, toggleDev] = useDevPanel()
  const [selection, setSelection] = useState<{ chatId: string; choice: ModelChoice } | null>(null)
  const history = useChatHistory(session.savedId, setMessages)
  const busy = status === 'submitted' || status === 'streaming'

  const selected = selection?.chatId === session.id ? selection.choice : undefined
  if (selection && !selected) setSelection(null)

  const { latest, handoffs } = getChatModelHistory(messages)
  const choice = selected ?? latest
  const current = models.find((model) => model.id === choice?.model) ?? models[0]
  const effort = current && modelEffort(current, choice?.model === current.id ? choice?.effort : undefined)
  const requestBody = current && effort ? { model: current.id, effort, permissionMode } : undefined
  const pendingHandoff = !busy && latest && current && latest.model !== current.id
    ? { from: latest.model, to: current.id }
    : undefined
  const lastModel = models.find((model) => model.id === latest?.model)
  const approvalBody = lastModel
    ? { model: lastModel.id, effort: modelEffort(lastModel, latest?.effort), permissionMode }
    : requestBody

  function send() {
    const text = input.trim()
    if (!text || busy || history.loading || !requestBody) return
    session.persist()
    // Sent per request, so you can switch model mid-conversation.
    sendMessage({ text }, { body: requestBody })
    setInput('')
  }

  function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    send()
  }

  function stopGeneration() {
    void fetch(`/api/chat/${session.id}/stop`, { method: 'POST' });
    stop(); // closes this tab's connection; the server aborts through the endpoint
  }

  // Deleting the chat that's open leaves you on a fresh one instead of on a chat that no longer exists.
  async function deleteChat(id: string) {
    if ((await chatList.remove(id)) && id === session.id) session.startNew()
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      send()
    }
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
              onChange={(choice) => setSelection({ chatId: session.id, choice })}
              footer={<PermissionPicker mode={permissionMode} onChange={setPermissionMode} />}
            />
          )}
          {busy ? (
            <InputGroupButton size="icon-sm" variant="default" onClick={stopGeneration} aria-label="Stop">
              <SquareIcon />
            </InputGroupButton>
          ) : (
            <InputGroupButton
              size="icon-sm"
              variant="default"
              type="submit"
              disabled={!input.trim() || !current || history.loading}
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
      {sidebarOpen && (
        <ChatSidebar
          chats={chatList.chats}
          activeId={session.id}
          error={chatList.error}
          onSelect={session.open}
          onNew={session.startNew}
          onDelete={deleteChat}
          onRename={(id, title) => chatList.update(id, { title })}
          onArchive={(id, archived) => chatList.update(id, { archived })}
          onRegenerateTitle={chatList.regenerateTitle}
          onClose={toggleSidebar}
        />
      )}
      <main className="mx-auto flex h-full w-full min-w-0 max-w-3xl flex-col gap-4 p-4">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-1">
            {!sidebarOpen && (
              <Button variant="ghost" size="icon-sm" onClick={toggleSidebar} aria-label="Show chat list">
                <PanelLeftIcon />
              </Button>
            )}
            <span className="text-sm font-medium">byo-harness</span>
          </div>
          <div className="flex items-center gap-1">
            {!sidebarOpen && (
              <Button variant="ghost" size="icon-sm" onClick={session.startNew} aria-label="New chat">
                <SquarePenIcon />
              </Button>
            )}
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

        {history.loading ? (
          <p className="flex flex-1 items-center justify-center text-sm text-muted-foreground">Loading chat…</p>
        ) : messages.length === 0 ? (
          // Empty chat: the composer sits in the middle, like a start page.
          <section className="flex flex-1 flex-col items-center justify-center gap-6 pb-[10vh]">
            <h1 className="text-center text-3xl font-semibold tracking-tight">What should we try?</h1>
            <div className="w-full">{composer}</div>
            {modelsError && <p className="text-sm text-destructive">{modelsError}</p>}
            {history.error && <p className="text-sm text-destructive">{history.error}</p>}
          </section>
        ) : (
          <>
            <MessageScrollerProvider autoScroll>
              <MessageScroller className="flex-1">
                <MessageScrollerViewport>
                  <MessageScrollerContent className="py-4 pr-4">
                    {messages.map((message, i) => {
                      const isLast = i === messages.length - 1
                      const streaming = isLast && status === 'streaming'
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
                                  <BubbleContent className="whitespace-pre-wrap">
                                    {message.parts.map((p) => (p.type === 'text' ? p.text : '')).join('')}
                                  </BubbleContent>
                                </Bubble>
                              </MessageContent>
                            </Message>
                          ) : (
                            <Message>
                              <MessageContent>
                                <AssistantResponse
                                  message={message}
                                  status={isLast ? status : 'ready'}
                                  onApprovalResponse={(response) =>
                                    addToolApprovalResponse({ ...response, options: { body: approvalBody } })
                                  }
                                />

                                {!streaming && (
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
                    {error && <p className="text-sm text-destructive">{error.message}</p>}
                    {modelsError && <p className="text-sm text-destructive">{modelsError}</p>}
                  </MessageScrollerContent>
                </MessageScrollerViewport>
                <MessageScrollerButton />
              </MessageScroller>
            </MessageScrollerProvider>

            {pendingHandoff && <ContextHandoff handoff={pendingHandoff} models={models} pending />}
            {composer}
          </>
        )}
      </main>
      {devOpen && <DevPanel messages={messages} status={status} onClose={toggleDev} />}
    </div>
  )
}
