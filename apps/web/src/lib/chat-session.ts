import { generateId, type UIMessage } from 'ai'
import { useQueryState } from 'nuqs'
import { useEffect, useState } from 'react'

/**
 * Which chat is open. It lives in `?chat=<id>`. A new chat gets a draft id right away (useChat needs
 * one), but the id only reaches the URL with the first message, so an empty chat leaves no trace.
 */
export function useChatSession() {
  const [chatId, setChatId] = useQueryState('chat')
  const [draftId, setDraftId] = useState(generateId)
  // The chat this tab created: its messages are already in memory, so there's nothing to load.
  const [createdId, setCreatedId] = useState<string | null>(null)

  return {
    id: chatId ?? draftId,
    /** Set when the chat came from the URL and its history has to be fetched. */
    savedId: chatId !== null && chatId !== createdId ? chatId : null,
    /** Call right before sending the first message of a new chat. */
    persist() {
      if (chatId !== null) return
      setCreatedId(draftId)
      void setChatId(draftId)
    },
    /** Opens a saved chat; its history is fetched again even if this tab created it. */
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

/**
 * Loads a saved chat's messages from GET /api/chats/:id/messages into useChat.
 * A 404 counts as an empty chat: the server creates it with the first message.
 */
export function useChatHistory<M extends UIMessage>(
  savedId: string | null,
  setMessages: (messages: M[]) => void,
) {
  const [result, setResult] = useState<{ id: string; error?: string } | null>(null)
  if (result && result.id !== savedId) setResult(null)

  useEffect(() => {
    if (savedId === null) return
    const controller = new AbortController()
    fetch(`/api/chats/${encodeURIComponent(savedId)}/messages`, { signal: controller.signal })
      .then(async (res) => {
        if (res.status === 404) return []
        if (!res.ok) throw new Error(`Couldn't load the chat (HTTP ${res.status}).`)
        return (await res.json()) as M[]
      })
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
