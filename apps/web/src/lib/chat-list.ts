import { useCallback, useEffect, useRef, useState } from 'react'

export const MAX_CHAT_TITLE_LENGTH = 60

// GET /api/chats: most recently updated first. Dates arrive as ISO strings.
export type ChatSummary = {
  id: string
  title: string | null
  archivedAt: string | null
  createdAt: string
  updatedAt: string
}

/** The saved chats. Call `refresh` after a turn ends: a new chat appears, an old one moves to the top. */
export function useChatList() {
  const [chats, setChats] = useState<ChatSummary[]>([])
  const [error, setError] = useState<string>()
  const listRequest = useRef<AbortController | null>(null)

  const refresh = useCallback(async () => {
    listRequest.current?.abort()
    const request = new AbortController()
    listRequest.current = request
    try {
      const res = await fetch('/api/chats', { signal: request.signal })
      if (!res.ok) throw new Error(`Couldn't load the chats (HTTP ${res.status}).`)
      const updated = (await res.json()) as ChatSummary[]
      if (request.signal.aborted) return
      setChats(updated)
      setError(undefined)
    } catch (e) {
      if (!request.signal.aborted) setError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  /** DELETE /api/chat/:id. Resolves true once the chat is gone, so the caller can leave it if it was open. */
  const remove = useCallback(async (id: string) => {
    try {
      const res = await fetch(`/api/chat/${encodeURIComponent(id)}`, { method: 'DELETE' })
      // A 404 means it's already gone; the list just needs to catch up.
      if (!res.ok && res.status !== 404) throw new Error(`Couldn't delete the chat (HTTP ${res.status}).`)
      setChats((prev) => prev.filter((chat) => chat.id !== id))
      setError(undefined)
      void refresh()
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return false
    }
  }, [refresh])

  async function changeChat(path: string, request: RequestInit, errorMessage: string) {
    try {
      const res = await fetch(path, request)
      if (!res.ok) {
        const body: unknown = await res.json().catch(() => null)
        const detail = body && typeof body === 'object' && 'error' in body ? body.error : undefined
        throw new Error(typeof detail === 'string' ? detail : `${errorMessage} (HTTP ${res.status}).`)
      }
      await refresh()
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return false
    }
  }

  function update(id: string, changes: { title?: string; archived?: boolean }) {
    return changeChat(`/api/chats/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(changes),
    }, "Couldn't update the chat")
  }

  function regenerateTitle(id: string) {
    return changeChat(`/api/chats/${encodeURIComponent(id)}/title/regenerate`, { method: 'POST' }, "Couldn't regenerate the chat title")
  }

  useEffect(() => {
    // refresh sets state after the request resolves, not synchronously; the rule can't see that.
    // oxlint-disable-next-line react/set-state-in-effect
    void refresh()
    return () => listRequest.current?.abort()
  }, [refresh])

  return { chats, error, refresh, remove, update, regenerateTitle }
}
