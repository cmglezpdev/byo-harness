import { useSyncExternalStore } from 'react'

export type DevEvent = {
  n: number
  type: string
  dir: '→' | '←'
  ms: number
  data: unknown
}

const log: DevEvent[] = []
let snapshot: DevEvent[] = []
const listeners = new Set<() => void>()
let scheduled = false

function flush() {
  if (scheduled) return
  scheduled = true
  requestAnimationFrame(() => {
    scheduled = false
    snapshot = log.slice()
    listeners.forEach((listener) => listener())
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
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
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

const eventType = (data: unknown) =>
  typeof data === 'object' && data !== null && 'type' in data ? String(data.type) : String(data)

async function logSseFrames(res: Response, start: number) {
  const elapsed = () => Math.round(performance.now() - start)
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  try {
    for (let next = await reader.read(); !next.done; next = await reader.read()) {
      buffer += next.value
      const frames = buffer.split('\n\n')
      buffer = frames.pop() ?? ''
      for (const line of frames.flatMap((frame) => frame.split('\n'))) {
        if (!line.startsWith('data:')) continue
        const data = parse(line.slice(5).trim())
        push({ type: eventType(data), dir: '←', ms: elapsed(), data })
      }
    }
  } catch (error) {
    push({ type: 'stream-aborted', dir: '←', ms: elapsed(), data: String(error) })
  }
}

export const loggingFetch: typeof fetch = async (input, init) => {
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
  if (res.body) void logSseFrames(res.clone(), start)
  return res
}
