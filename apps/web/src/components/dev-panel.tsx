import { Trash2Icon, XIcon } from 'lucide-react'
import { useRef, type CSSProperties, type PointerEvent } from 'react'
import { JsonSection } from '@/components/json-section'
import { Button } from '@/components/ui/button'
import { clearEvents, useEventLog } from '@/lib/event-log'
import { drag, MIN_CHAT_WIDTH, useStored } from '@/lib/panel'

export function useDevPanel() {
  const [open, setOpen] = useStored('devPanel.open', false)
  return [open, () => setOpen((prev) => !prev)] as const
}

const MIN_WIDTH = 280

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
