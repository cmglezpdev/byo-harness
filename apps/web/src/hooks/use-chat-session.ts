import { generateId } from 'ai'
import { useQueryState } from 'nuqs'
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { ChatMessage } from '@/lib/types'

export function useChatSession() {
  const [chatId, setChatId] = useQueryState('chat')
  const [draftId, setDraftId] = useState(generateId)
  const [createdId, setCreatedId] = useState<string | null>(null)

  return {
    id: chatId ?? draftId,
    savedId: chatId !== null && chatId !== createdId ? chatId : null,
    persist() {
      if (chatId !== null) return
      setCreatedId(draftId)
      void setChatId(draftId)
    },
    open(id: string) {
      if (id === chatId) return
      setCreatedId(null)
      void setChatId(id)
    },
    startNew() {
      setDraftId(generateId())
      setCreatedId(null)
      void setChatId(null)
    },
  }
}

export function useChatHistory(savedId: string | null, setMessages: (messages: ChatMessage[]) => void) {
  const [result, setResult] = useState<{ id: string; error?: string } | null>(null)
  if (result && result.id !== savedId) setResult(null)

  useEffect(() => {
    if (savedId === null) return
    const controller = new AbortController()
    api.messages(savedId, controller.signal)
      .then((messages) => {
        if (controller.signal.aborted) return
        setMessages(messages)
        setResult({ id: savedId })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setResult({ id: savedId, error: error instanceof Error ? error.message : String(error) })
      })
    return () => controller.abort()
  }, [savedId, setMessages])

  const current = result?.id === savedId ? result : null
  return { loading: savedId !== null && current === null, error: current?.error }
}
