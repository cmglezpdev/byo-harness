import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '@/api/client'
import type { ChatSummary, ChatUpdate } from '@/lib/types'

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

export function useChatList() {
  const [chats, setChats] = useState<ChatSummary[]>([])
  const [error, setError] = useState<string>()
  const listRequest = useRef<AbortController | null>(null)

  const refresh = useCallback(async () => {
    listRequest.current?.abort()
    const request = new AbortController()
    listRequest.current = request
    try {
      const updated = await api.chats(request.signal)
      if (request.signal.aborted) return
      setChats(updated)
      setError(undefined)
    } catch (e) {
      if (!request.signal.aborted) setError(messageOf(e))
    }
  }, [])

  const attempt = useCallback(async (action: () => Promise<unknown>) => {
    try {
      await action()
      await refresh()
      return true
    } catch (e) {
      setError(messageOf(e))
      return false
    }
  }, [refresh])

  const remove = useCallback((id: string) => attempt(async () => {
    await api.deleteChat(id)
    setChats((prev) => prev.filter((chat) => chat.id !== id))
  }), [attempt])

  const update = (id: string, changes: ChatUpdate) => attempt(() => api.updateChat(id, changes))

  const regenerateTitle = (id: string) => attempt(() => api.regenerateTitle(id))

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void refresh()
    return () => listRequest.current?.abort()
  }, [refresh])

  return { chats, error, refresh, remove, update, regenerateTitle }
}
