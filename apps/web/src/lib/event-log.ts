import { DefaultChatTransport, type UIMessage } from 'ai'
import { useSyncExternalStore } from 'react'
import { toChatAction } from './chat-request.ts'

// An in-memory log of the chat traffic: each request useChat sends and each SSE chunk the server
// streams back. Nothing is saved, so a reload clears it.
export type DevEvent = {
  n: number
  type: string
  dir: '→' | '←'
  // Milliseconds since the request that produced this event was sent.
  ms: number
  data: unknown
}

const log: DevEvent[] = []
let snapshot: DevEvent[] = []
const listeners = new Set<() => void>()
let scheduled = false

// Text deltas arrive many times per second; repaint at most once per frame.
function flush() {
  if (scheduled) return
  scheduled = true
  requestAnimationFrame(() => {
    scheduled = false
    snapshot = log.slice()
    listeners.forEach((l) => l())
  })
}

function push(event: Omit<DevEvent, 'n'>) {
  log.push({ n: log.length, ...event })
  flush()
}

export function clearEvents() {
  log.length = 0
  flush()
}

export function useEventLog() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => snapshot,
  )
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

// Reads a copy of the response, so useChat still gets the original stream untouched.
async function readStream(res: Response, start: number) {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += value
      // SSE frames end with a blank line; each one carries a "data: <json>" line.
      const frames = buffer.split('\n\n')
      buffer = frames.pop() ?? ''
      for (const frame of frames) {
        for (const line of frame.split('\n')) {
          if (!line.startsWith('data:')) continue
          const data = parse(line.slice(5).trim())
          const type =
            typeof data === 'object' && data !== null && 'type' in data ? String(data.type) : String(data)
          push({ type, dir: '←', ms: Math.round(performance.now() - start), data })
        }
      }
    }
  } catch (error) {
    push({ type: 'stream-aborted', dir: '←', ms: Math.round(performance.now() - start), data: String(error) })
  }
}

const loggingFetch: typeof fetch = async (input, init) => {
  const start = performance.now()
  const url = input instanceof Request ? input.url : String(input)
  push({
    type: `${init?.method ?? 'GET'} ${url}`,
    dir: '→',
    ms: 0,
    data: typeof init?.body === 'string' ? parse(init.body) : (init?.body ?? null),
  })
  const res = await fetch(input, init)
  push({ type: `HTTP ${res.status}`, dir: '←', ms: Math.round(performance.now() - start), data: null })
  if (res.body) void readStream(res.clone(), start)
  return res
}

// POST /api/chat with the chat id and only what changed (see chat-request.ts), not the whole history.
// Every request and chunk also goes into the dev panel's log.
export function createLoggingTransport<M extends UIMessage>() {
  return new DefaultChatTransport<M>({
    resumeStreamIsReplay: true,
    fetch: loggingFetch,
    // `body` is what sendMessage / addToolApprovalResponse passed: model, effort, permission mode.
    prepareSendMessagesRequest: ({ id, messages, body, trigger }) => ({
      body: { ...body, chatId: id, ...toChatAction(messages, trigger) },
    }),
  })
}
