import { useCallback, useEffect, useState } from 'react'

// GET /api/chats: most recently updated first. Dates arrive as ISO strings.
export type ChatSummary = {
  id: string
  title: string | null
  createdAt: string
  updatedAt: string
}

/** The saved chats. Call `refresh` after a turn ends: a new chat appears, an old one moves to the top. */
export function useChatList() {
  const [chats, setChats] = useState<ChatSummary[]>([])
  const [error, setError] = useState<string>()

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/chats')
      if (!res.ok) throw new Error(`Couldn't load the chats (HTTP ${res.status}).`)
      setChats((await res.json()) as ChatSummary[])
      setError(undefined)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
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
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return false
    }
  }, [])

  useEffect(() => {
    // refresh sets state after the request resolves, not synchronously; the rule can't see that.
    // oxlint-disable-next-line react/set-state-in-effect
    void refresh()
  }, [refresh])

  return { chats, error, refresh, remove }
}
