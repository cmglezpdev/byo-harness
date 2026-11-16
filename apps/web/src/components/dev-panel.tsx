import {
  CheckIcon,
  ChevronDownIcon,
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  ChevronUpIcon,
  CopyIcon,
  SearchIcon,
  XIcon,
} from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { JsonNode, pathsWithMatches, ROOT, type TreeState } from '@/components/json-tree'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const STORAGE_KEY = 'devPanel'

// Dev mode is a per-browser preference, so localStorage is enough.
export function useDevPanel() {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === 'open'
    } catch {
      return false
    }
  })
  function toggle() {
    setOpen((prev) => {
      try {
        localStorage.setItem(STORAGE_KEY, prev ? 'closed' : 'open')
      } catch {}
      return !prev
    })
  }
  return [open, toggle] as const
}

type Props = {
  messages: unknown[]
  status: string
  onClose: () => void
}

// The raw useChat messages as a live, foldable JSON tree with search.
export function DevPanel({ messages, status, onClose }: Props) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [count, setCount] = useState(0)
  const [defaultDepth, setDefaultDepth] = useState(1)
  const [overrides, setOverrides] = useState(() => new Map<string, boolean>())
  const [copied, setCopied] = useState(false)
  const treeRef = useRef<HTMLDivElement>(null)

  const autoOpen = useMemo(() => pathsWithMatches(messages, query), [messages, query])
  const state: TreeState = {
    query,
    autoOpen,
    overrides,
    defaultDepth,
    onToggle: (path, open) => setOverrides((prev) => new Map(prev).set(path, open)),
  }

  const marks = () => [...(treeRef.current?.querySelectorAll('mark[data-json-match]') ?? [])]
  const current = count === 0 ? -1 : Math.min(active, count - 1)

  // Recount after every render: streaming text can add hits while you look. The count comes from
  // the DOM, not the data, so hits inside nodes you folded by hand are left out.
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const all = marks()
    // oxlint-disable-next-line react/set-state-in-effect
    setCount(all.length)
    all.forEach((m, i) => m.toggleAttribute('data-active', i === current))
  })

  // Scroll only when you move between hits, not on every streamed chunk.
  useEffect(() => {
    marks()[current]?.scrollIntoView({ block: 'center' })
  }, [query, current])

  function step(delta: number) {
    if (count === 0) return
    setActive((current + delta + count) % count)
  }

  function onSearchKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault()
      step(e.shiftKey ? -1 : 1)
    } else if (e.key === 'Escape') {
      setQuery('')
    }
  }

  function setAll(depth: number) {
    setDefaultDepth(depth)
    setOverrides(new Map())
  }

  async function copy() {
    await navigator.clipboard.writeText(JSON.stringify(messages, null, 2))
    setCopied(true)
    setTimeout(() => setCopied(false), 1200)
  }

  return (
    <aside className="fixed inset-y-0 right-0 z-40 flex w-full flex-col border-l bg-background md:static md:w-md md:shrink-0 lg:w-136">
      <div className="flex items-center gap-1 border-b px-3 py-2">
        <span className="text-sm font-medium">Messages</span>
        <span className="ml-1 text-xs text-muted-foreground">
          {messages.length} · {status}
        </span>
        <div className="ml-auto flex items-center">
          <Button variant="ghost" size="icon-sm" onClick={() => setAll(Infinity)} aria-label="Expand all">
            <ChevronsUpDownIcon />
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={() => setAll(1)} aria-label="Collapse all">
            <ChevronsDownUpIcon />
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={copy} aria-label="Copy JSON">
            {copied ? <CheckIcon /> : <CopyIcon />}
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close dev panel">
            <XIcon />
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-1 border-b px-3 py-2">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActive(0)
            }}
            onKeyDown={onSearchKey}
            placeholder="Search keys and values…"
            className="h-7 pl-7 text-xs md:text-xs"
          />
        </div>
        {query && (
          <span className="w-12 text-center text-xs tabular-nums text-muted-foreground">
            {count === 0 ? '0' : `${current + 1}/${count}`}
          </span>
        )}
        <Button variant="ghost" size="icon-sm" onClick={() => step(-1)} disabled={count === 0} aria-label="Previous match">
          <ChevronUpIcon />
        </Button>
        <Button variant="ghost" size="icon-sm" onClick={() => step(1)} disabled={count === 0} aria-label="Next match">
          <ChevronDownIcon />
        </Button>
      </div>

      <div ref={treeRef} className="flex-1 overflow-auto px-2 py-2 font-mono text-xs leading-5">
        <JsonNode value={messages} path={ROOT} depth={0} state={state} />
      </div>
    </aside>
  )
}
