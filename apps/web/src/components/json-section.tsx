import {
  CheckIcon,
  ChevronDownIcon,
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  ChevronUpIcon,
  CopyIcon,
  SearchIcon,
} from 'lucide-react'
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { JsonNode, pathsWithMatches, ROOT, type TreeState } from '@/components/json-tree'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

type Props = {
  title: string
  meta: ReactNode
  value: unknown[]
  // Share of the panel's free height this section's body takes (flex-grow). 0 leaves only the header.
  grow: number
  // Keep the tree scrolled to the bottom while new items arrive, unless you scrolled up.
  follow?: boolean
  actions?: ReactNode
  onHeaderPointerDown?: (e: PointerEvent<HTMLDivElement>) => void
  headerClassName?: string
}

// A titled, searchable JSON tree. It renders two flex children (header and body) so the panel can
// size the bodies against each other while every header stays visible.
export function JsonSection({
  title,
  meta,
  value,
  grow,
  follow,
  actions,
  onHeaderPointerDown,
  headerClassName,
}: Props) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [count, setCount] = useState(0)
  const [defaultDepth, setDefaultDepth] = useState(1)
  const [overrides, setOverrides] = useState(() => new Map<string, boolean>())
  const [copied, setCopied] = useState(false)
  const treeRef = useRef<HTMLDivElement>(null)
  const atBottom = useRef(true)

  const autoOpen = useMemo(() => pathsWithMatches(value, query), [value, query])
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

  // Tail the log like a terminal. Searching takes over the scroll position.
  useLayoutEffect(() => {
    const el = treeRef.current
    if (follow && !query && el && atBottom.current) el.scrollTop = el.scrollHeight
  }, [follow, query, value])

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
    await navigator.clipboard.writeText(JSON.stringify(value, null, 2))
    setCopied(true)
    setTimeout(() => setCopied(false), 1200)
  }

  return (
    <>
      <div
        data-section-header=""
        onPointerDown={onHeaderPointerDown}
        className={cn('flex flex-none items-center gap-1 border-b px-3 py-1.5', headerClassName)}
      >
        <span className="text-sm font-medium">{title}</span>
        <span className="ml-1 text-xs text-muted-foreground">{meta}</span>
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
          {actions}
        </div>
      </div>

      <div className="flex min-h-0 basis-0 flex-col overflow-hidden" style={{ flexGrow: grow }}>
        <div className="flex flex-none items-center gap-1 border-b px-3 py-2">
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

        <div
          ref={treeRef}
          onScroll={(e) => {
            const el = e.currentTarget
            atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24
          }}
          className="min-h-0 flex-1 overflow-auto px-2 py-2 font-mono text-xs leading-5"
        >
          <JsonNode value={value} path={ROOT} depth={0} state={state} />
        </div>
      </div>
    </>
  )
}
