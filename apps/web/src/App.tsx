import { useChat } from '@ai-sdk/react'
import { lastAssistantMessageIsCompleteWithApprovalResponses } from 'ai'
import { useState } from 'react'
import { api } from '@/api/client'
import { createChatTransport } from '@/api/chat-transport'
import { AppHeader } from '@/components/app-header'
import { ChatSidebar } from '@/components/chat-sidebar'
import { Composer } from '@/components/composer'
import { ContextHandoff } from '@/components/context-handoff'
import { ContextRing } from '@/components/context-ring'
import { DevPanel } from '@/components/dev-panel'
import { MessageList } from '@/components/message-list'
import { ModelPicker } from '@/components/model-picker'
import { PermissionPicker } from '@/components/permission-picker'
import { useChatList } from '@/hooks/use-chat-list'
import { useChatHistory, useChatSession } from '@/hooks/use-chat-session'
import { useModelSelection } from '@/hooks/use-model-selection'
import { useModels } from '@/hooks/use-models'
import { useStored, useStoredToggle } from '@/hooks/use-stored'
import { contextTokens } from '@/lib/models'
import { isPermissionMode } from '@/lib/permissions'
import type { ChatMessage } from '@/lib/types'

const transport = createChatTransport<ChatMessage>()

export default function App() {
  const { models, error: modelsError } = useModels()
  const [permissionMode, setPermissionMode] = useStored('permission-mode', 'supervised', isPermissionMode)
  const [sidebarOpen, toggleSidebar] = useStoredToggle('chatSidebar.open', true)
  const [devOpen, toggleDev] = useStoredToggle('devPanel.open', false)
  const session = useChatSession()
  const chatList = useChatList()
  const { messages, setMessages, sendMessage, addToolApprovalResponse, status, stop, error } = useChat<ChatMessage>({
    id: session.id,
    transport,
    resume: true,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
    onData: (part) => {
      if (part.type === 'data-chat-title') void chatList.refresh()
    },
    onFinish: () => void chatList.refresh(),
  })
  const history = useChatHistory(session.savedId, setMessages)
  const busy = status === 'submitted' || status === 'streaming'
  const model = useModelSelection({ chatId: session.id, models, messages, permissionMode, busy })
  const [input, setInput] = useState('')

  function send() {
    const text = input.trim()
    if (!text || busy || history.loading || !model.sendBody) return
    session.persist()
    sendMessage({ text }, { body: model.sendBody })
    setInput('')
  }

  function stopGeneration() {
    void api.stopChat(session.id)
    stop()
  }

  async function deleteChat(id: string) {
    if ((await chatList.remove(id)) && id === session.id) session.startNew()
  }

  const composer = (
    <Composer
      value={input}
      onChange={setInput}
      onSend={send}
      onStop={stopGeneration}
      busy={busy}
      canSend={Boolean(input.trim() && model.current && !history.loading)}
      controls={model.current && model.effort && (
        <>
          <ContextRing usedTokens={contextTokens(messages)} maxTokens={model.current.contextWindow} />
          <ModelPicker
            models={models}
            current={model.current}
            effort={model.effort}
            onChange={model.select}
            footer={<PermissionPicker mode={permissionMode} onChange={setPermissionMode} />}
          />
        </>
      )}
    />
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
        <AppHeader
          sidebarOpen={sidebarOpen}
          devOpen={devOpen}
          onShowSidebar={toggleSidebar}
          onNewChat={session.startNew}
          onToggleDev={toggleDev}
        />
        {history.loading ? (
          <p className="flex flex-1 items-center justify-center text-sm text-muted-foreground">Loading chat…</p>
        ) : messages.length === 0 ? (
          <section className="flex flex-1 flex-col items-center justify-center gap-6 pb-[10vh]">
            <h1 className="text-center text-3xl font-semibold tracking-tight">What should we try?</h1>
            <div className="w-full">{composer}</div>
            {modelsError && <p className="text-sm text-destructive">{modelsError}</p>}
            {history.error && <p className="text-sm text-destructive">{history.error}</p>}
          </section>
        ) : (
          <>
            <MessageList
              messages={messages}
              status={status}
              models={models}
              handoffs={model.handoffs}
              errors={[error?.message, modelsError]}
              onApprovalResponse={(response) =>
                addToolApprovalResponse({ ...response, options: { body: model.approvalBody } })}
            />
            {model.pendingHandoff && <ContextHandoff handoff={model.pendingHandoff} models={models} pending />}
            {composer}
          </>
        )}
      </main>
      {devOpen && <DevPanel messages={messages} status={status} onClose={toggleDev} />}
    </div>
  )
}
