import type { PointerEvent } from 'react'

export const MIN_CHAT_WIDTH = 320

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
