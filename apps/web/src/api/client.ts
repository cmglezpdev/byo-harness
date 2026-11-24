import type { ChatMessage, ChatSummary, ChatUpdate, ModelInfo } from '@/lib/types'

const chatPath = (id: string) => `/api/chats/${encodeURIComponent(id)}`

async function request<T>(path: string, init: RequestInit, failure: string): Promise<T> {
  const res = await fetch(path, init)
  if (!res.ok) {
    const body: unknown = await res.json().catch(() => null)
    const detail = body && typeof body === 'object' && 'error' in body ? body.error : undefined
    throw new Error(typeof detail === 'string' ? detail : `${failure} (HTTP ${res.status}).`)
  }
  return res.json() as Promise<T>
}

const sendJson = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export const api = {
  models: () => request<ModelInfo[]>('/api/models', {}, "Couldn't load the models"),

  chats: (signal?: AbortSignal) => request<ChatSummary[]>('/api/chats', { signal }, "Couldn't load the chats"),

  async messages(id: string, signal?: AbortSignal) {
    const res = await fetch(`${chatPath(id)}/messages`, { signal })
    if (res.status === 404) return []
    if (!res.ok) throw new Error(`Couldn't load the chat (HTTP ${res.status}).`)
    return (await res.json()) as ChatMessage[]
  },

  updateChat: (id: string, changes: ChatUpdate) =>
    request<ChatSummary>(chatPath(id), sendJson('PATCH', changes), "Couldn't update the chat"),

  regenerateTitle: (id: string) =>
    request<ChatSummary>(`${chatPath(id)}/title/regenerate`, { method: 'POST' }, "Couldn't regenerate the chat title"),

  async deleteChat(id: string) {
    const res = await fetch(`/api/chat/${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (!res.ok && res.status !== 404) throw new Error(`Couldn't delete the chat (HTTP ${res.status}).`)
  },

  stopChat: (id: string) => fetch(`/api/chat/${encodeURIComponent(id)}/stop`, { method: 'POST' }),
}
