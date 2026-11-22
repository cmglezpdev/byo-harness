import { ArchiveIcon, ArchiveRestoreIcon, ChevronRightIcon, EllipsisIcon, LoaderCircleIcon, PencilIcon, RefreshCwIcon, SquarePenIcon, Trash2Icon, XIcon } from 'lucide-react'
import { type CSSProperties, type PointerEvent, useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { MAX_CHAT_TITLE_LENGTH, type ChatSummary } from '@/lib/chat-list'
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
  onRename: (id: string, title: string) => Promise<boolean>
  onArchive: (id: string, archived: boolean) => Promise<boolean>
  onRegenerateTitle: (id: string) => Promise<boolean>
  onClose: () => void
}

export function ChatSidebar({ chats, activeId, error, onSelect, onNew, onDelete, onRename, onArchive, onRegenerateTitle, onClose }: Props) {
  const [width, setWidth] = useStored('chatSidebar.width', 260)
  const [archivedOpen, setArchivedOpen] = useState(false)
  const active = chats.filter((chat) => chat.archivedAt === null)
  const archived = chats.filter((chat) => chat.archivedAt !== null)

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

  function row(chat: ChatSummary) {
    const isArchived = chat.archivedAt !== null
    return (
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
        <ChatMenu
          title={chat.title}
          archived={isArchived}
          onRename={(title) => onRename(chat.id, title)}
          onArchive={() => onArchive(chat.id, !isArchived)}
          onRegenerateTitle={() => onRegenerateTitle(chat.id)}
          onDelete={() => onDelete(chat.id)}
        />
      </li>
    )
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
        {error && <p role="alert" className="px-2 py-1 text-sm text-destructive">{error}</p>}
        {active.length === 0 && !error && <p className="px-2 py-1 text-sm text-muted-foreground">No chats yet.</p>}
        <ul className="flex flex-col gap-0.5">{active.map(row)}</ul>

        {archived.length > 0 && (
          <div className="mt-3">
            <button
              type="button"
              onClick={() => setArchivedOpen((open) => !open)}
              aria-expanded={archivedOpen}
              className="flex w-full items-center gap-1 px-2 py-1 text-xs text-muted-foreground hover:text-foreground"
            >
              <ChevronRightIcon className={cn('size-3.5 transition-transform', archivedOpen && 'rotate-90')} />
              Archived ({archived.length})
            </button>
            {archivedOpen && <ul className="flex flex-col gap-0.5">{archived.map(row)}</ul>}
          </div>
        )}
      </nav>
    </aside>
  )
}

type ChatMenuProps = {
  title: string | null
  archived: boolean
  onRename: (title: string) => Promise<boolean>
  onArchive: () => Promise<boolean>
  onRegenerateTitle: () => Promise<boolean>
  onDelete: () => void
}

function ChatMenu({ title, archived, onRename, onArchive, onRegenerateTitle, onDelete }: ChatMenuProps) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const titleInputId = useId()

  function changeOpen(next: boolean) {
    setOpen(next)
    if (!next) setDraft(null)
  }

  async function run(action: () => Promise<boolean>) {
    setPending(true)
    try {
      if (await action()) changeOpen(false)
    } finally {
      setPending(false)
    }
  }

  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <PopoverTrigger
        render={<Button variant="ghost" size="icon-xs" aria-label={`Options for ${title || 'Untitled chat'}`} aria-busy={pending} />}
        className="absolute top-1/2 right-1 -translate-y-1/2 data-popup-open:opacity-100 md:opacity-0 md:aria-busy:opacity-100 md:group-focus-within/chat:opacity-100 md:group-hover/chat:opacity-100"
      >
        {pending ? <LoaderCircleIcon className="animate-spin" /> : <EllipsisIcon />}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-48 gap-0 p-1">
        {draft === null ? (
          <>
            <Button variant="ghost" size="sm" className="justify-start" disabled={pending} onClick={() => setDraft(title ?? '')}>
              <PencilIcon />
              Rename
            </Button>
            <Button variant="ghost" size="sm" className="justify-start" disabled={pending} onClick={() => void run(onRegenerateTitle)}>
              <RefreshCwIcon />
              Regenerate title
            </Button>
            <Button variant="ghost" size="sm" className="justify-start" disabled={pending} onClick={() => void run(onArchive)}>
              {archived ? <ArchiveRestoreIcon /> : <ArchiveIcon />}
              {archived ? 'Unarchive' : 'Archive'}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="justify-start text-destructive hover:text-destructive"
              disabled={pending}
              onClick={() => { changeOpen(false); onDelete() }}
            >
              <Trash2Icon />
              Delete
            </Button>
          </>
        ) : (
          <form className="flex flex-col gap-2 p-1" onSubmit={(event) => {
            event.preventDefault()
            if (draft.trim() && !pending) void run(() => onRename(draft.trim()))
          }}>
            <label htmlFor={titleInputId}>Chat title</label>
            <Input id={titleInputId} value={draft} maxLength={MAX_CHAT_TITLE_LENGTH} required autoFocus disabled={pending} onChange={(event) => setDraft(event.target.value)} />
            <div className="flex justify-end gap-1">
              <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => setDraft(null)}>Cancel</Button>
              <Button type="submit" size="sm" disabled={pending || !draft.trim()}>{pending ? 'Saving…' : 'Save'}</Button>
            </div>
          </form>
        )}
      </PopoverContent>
    </Popover>
  )
}
