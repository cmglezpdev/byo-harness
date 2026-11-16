import { Trash2Icon, XIcon } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { JsonSection } from '@/components/json-section'
import { Button } from '@/components/ui/button'
import { clearEvents, useEventLog } from '@/lib/event-log'

function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw === null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

// Dev mode, panel width and split are per-browser preferences, so localStorage is enough.
function useStored<T>(key: string, fallback: T) {
  const [value, setValue] = useState(() => readStored(key, fallback))
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {}
  }, [key, value])
  return [value, setValue] as const
}

export function useDevPanel() {
  const [open, setOpen] = useStored('devPanel.open', false)
  return [open, () => setOpen((prev) => !prev)] as const
}

const MIN_WIDTH = 280
const MIN_CHAT_WIDTH = 320

// Follows the pointer until release. Text selection is off meanwhile so the drag doesn't highlight the page.
function drag(e: PointerEvent, cursor: string, onMove: (ev: globalThis.PointerEvent) => void) {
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

type Props = {
  messages: unknown[]
  status: string
  onClose: () => void
}

// Right-side dev panel: the useChat messages on top, the raw request/SSE log below.
export function DevPanel({ messages, status, onClose }: Props) {
  const events = useEventLog()
  const [width, setWidth] = useStored('devPanel.width', 544)
  // Share of the free height given to the messages tree; the events tree gets the rest.
  const [split, setSplit] = useStored('devPanel.split', 0.5)
  const asideRef = useRef<HTMLElement>(null)

  function resizeWidth(e: PointerEvent) {
    drag(e, 'col-resize', (ev) => {
      const max = window.innerWidth - MIN_CHAT_WIDTH
      setWidth(Math.round(Math.min(max, Math.max(MIN_WIDTH, window.innerWidth - ev.clientX))))
    })
  }

  // Dragging the Events header moves the line between the two trees. All the way up leaves only
  // the Messages header; all the way down leaves only the Events header.
  function resizeSplit(e: PointerEvent<HTMLDivElement>) {
    const aside = asideRef.current
    const header = e.currentTarget
    const messagesHeader = aside?.querySelector('[data-section-header]')
    if (!aside || !messagesHeader) return
    const grabOffset = e.clientY - header.getBoundingClientRect().top
    drag(e, 'row-resize', (ev) => {
      const top = messagesHeader.getBoundingClientRect().bottom
      const free = aside.getBoundingClientRect().bottom - top - header.offsetHeight
      if (free <= 0) return
      setSplit(Math.min(1, Math.max(0, (ev.clientY - grabOffset - top) / free)))
    })
  }

  return (
    <aside
      ref={asideRef}
      style={{ '--dev-w': `${width}px` } as CSSProperties}
      className="fixed inset-y-0 right-0 z-40 flex w-full flex-col border-l bg-background md:relative md:w-(--dev-w) md:shrink-0"
    >
      {/* Width handle, straddling the left border. */}
      <div
        onPointerDown={resizeWidth}
        className="absolute inset-y-0 -left-1 z-10 hidden w-2 cursor-col-resize hover:bg-ring/30 md:block"
        aria-hidden
      />

      <JsonSection
        title="Messages"
        meta={`${messages.length} · ${status}`}
        value={messages}
        grow={split}
        actions={
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close dev panel">
            <XIcon />
          </Button>
        }
      />

      <JsonSection
        title="Events"
        meta={`${events.length}`}
        value={events}
        grow={1 - split}
        follow
        onHeaderPointerDown={resizeSplit}
        headerClassName="cursor-row-resize border-t select-none hover:bg-muted/40"
        actions={
          <Button variant="ghost" size="icon-sm" onClick={clearEvents} aria-label="Clear events">
            <Trash2Icon />
          </Button>
        }
      />
    </aside>
  )
}
