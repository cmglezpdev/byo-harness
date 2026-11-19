import { EllipsisIcon, SquarePenIcon, Trash2Icon, XIcon } from 'lucide-react'
import { type CSSProperties, type PointerEvent, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { ChatSummary } from '@/lib/chat-list'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { drag, MIN_CHAT_WIDTH, useStored } from '@/lib/panel'
import { cn } from '@/lib/utils'

export function useChatSidebar() {
  const [open, setOpen] = useStored('chatSidebar.open', true)
  return [open, () => setOpen((prev) => !prev)] as const
}

const MIN_WIDTH = 200
const MAX_WIDTH = 480

type Props = {
  chats: ChatSummary[]
  activeId: string
  error?: string
  onSelect: (id: string) => void
  onNew: () => void
  onDelete: (id: string) => void
  onClose: () => void
}

// Left-side panel: every saved chat, newest activity first. Clicking one opens it.
export function ChatSidebar({ chats, activeId, error, onSelect, onNew, onDelete, onClose }: Props) {
  const [width, setWidth] = useStored('chatSidebar.width', 260)

  function resizeWidth(e: PointerEvent) {
    drag(e, 'col-resize', (ev) => {
      const max = Math.min(MAX_WIDTH, window.innerWidth - MIN_CHAT_WIDTH)
      setWidth(Math.round(Math.min(max, Math.max(MIN_WIDTH, ev.clientX))))
    })
  }

  // On a phone the panel covers the chat, so picking one should also get it out of the way.
  function select(id: string) {
    onSelect(id)
    if (window.matchMedia('(max-width: 767px)').matches) onClose()
  }

  return (
    <aside
      style={{ '--sidebar-w': `${width}px` } as CSSProperties}
      className="fixed inset-y-0 left-0 z-40 flex w-full flex-col border-r bg-background md:relative md:w-(--sidebar-w) md:shrink-0"
    >
      {/* Width handle, straddling the right border. */}
      <div
        onPointerDown={resizeWidth}
        className="absolute inset-y-0 -right-1 z-10 hidden w-2 cursor-col-resize hover:bg-ring/30 md:block"
        aria-hidden
      />

      <header className="flex items-center justify-between gap-2 px-3 py-2">
        <span className="text-sm font-medium">Chats</span>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon-sm" onClick={onNew} aria-label="New chat">
            <SquarePenIcon />
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close chat list">
            <XIcon />
          </Button>
        </div>
      </header>

      <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-2" aria-label="Chats">
        {error && <p className="px-2 py-1 text-sm text-destructive">{error}</p>}
        {chats.length === 0 && !error && (
          <p className="px-2 py-1 text-sm text-muted-foreground">No chats yet.</p>
        )}
        <ul className="flex flex-col gap-0.5">
          {chats.map((chat) => (
            <li key={chat.id} className="group/chat relative">
              <button
                type="button"
                onClick={() => select(chat.id)}
                aria-current={chat.id === activeId ? 'page' : undefined}
                title={chat.title ?? undefined}
                className={cn(
                  'w-full truncate rounded-md py-1.5 pr-8 pl-2 text-left text-sm transition-colors hover:bg-muted',
                  chat.id === activeId && 'bg-muted font-medium',
                )}
              >
                {chat.title || 'Untitled chat'}
              </button>
              <ChatMenu title={chat.title || 'Untitled chat'} onDelete={() => onDelete(chat.id)} />
            </li>
          ))}
        </ul>
      </nav>
    </aside>
  )
}

// The three dots at the end of a row. Hidden until hover on desktop; always there on touch screens.
function ChatMenu({ title, onDelete }: { title: string; onDelete: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={<Button variant="ghost" size="icon-xs" aria-label={`Options for ${title}`} />}
        className="absolute top-1/2 right-1 -translate-y-1/2 data-popup-open:opacity-100 md:opacity-0 md:group-focus-within/chat:opacity-100 md:group-hover/chat:opacity-100"
      >
        <EllipsisIcon />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-36 gap-0 p-1">
        <Button
          variant="ghost"
          size="sm"
          className="justify-start text-destructive hover:text-destructive"
          onClick={() => {
            setOpen(false)
            onDelete()
          }}
        >
          <Trash2Icon />
          Delete
        </Button>
      </PopoverContent>
    </Popover>
  )
}
