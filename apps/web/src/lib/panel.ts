import { useEffect, useState, type PointerEvent } from 'react'

function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw === null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

// Which panels are open and how wide they are: per-browser preferences, so localStorage is enough.
export function useStored<T>(key: string, fallback: T) {
  const [value, setValue] = useState(() => readStored(key, fallback))
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {}
  }, [key, value])
  return [value, setValue] as const
}

/** Side panels never squeeze the chat column below this. */
export const MIN_CHAT_WIDTH = 320

// Follows the pointer until release. Text selection is off meanwhile so the drag doesn't highlight the page.
export function drag(e: PointerEvent, cursor: string, onMove: (ev: globalThis.PointerEvent) => void) {
  if ((e.target as HTMLElement).closest('button, input')) return
  e.preventDefault()
  const body = document.body.style
  body.userSelect = 'none'
  body.cursor = cursor
  const up = () => {
    window.removeEventListener('pointermove', onMove)
    body.userSelect = ''
    body.cursor = ''
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', up, { once: true })
}
