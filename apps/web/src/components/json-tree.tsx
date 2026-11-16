import { ChevronRightIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

// A console-style JSON viewer: containers fold, search hits are wrapped in <mark data-json-match>.
// Paths are the keys from the root joined with SEP, so they stay unique even when keys contain dots.
const SEP = '\u0000'
export const ROOT = '$'

type Container = Record<string, unknown> | unknown[]

function isContainer(v: unknown): v is Container {
  return typeof v === 'object' && v !== null
}

function entries(v: Container): [string, unknown][] {
  return Array.isArray(v) ? v.map((item, i) => [String(i), item]) : Object.entries(v)
}

function primitiveText(v: unknown): string {
  if (typeof v === 'string') return v
  if (v === undefined) return 'undefined'
  return String(v)
}

// Paths whose subtree holds a search hit. They open on their own so every hit is visible.
export function pathsWithMatches(value: unknown, query: string): Set<string> {
  const open = new Set<string>()
  const needle = query.toLowerCase()
  if (!needle) return open

  const walk = (v: unknown, path: string): boolean => {
    if (!isContainer(v)) return primitiveText(v).toLowerCase().includes(needle)
    let hit = false
    for (const [key, child] of entries(v)) {
      const keyHit = !Array.isArray(v) && key.toLowerCase().includes(needle)
      if (walk(child, path + SEP + key) || keyHit) hit = true
    }
    if (hit) open.add(path)
    return hit
  }
  walk(value, ROOT)
  return open
}

function Highlight({ text, query }: { text: string; query: string }) {
  if (!query) return text
  const lower = text.toLowerCase()
  const needle = query.toLowerCase()
  const out: ReactNode[] = []
  let i = 0
  for (let at = lower.indexOf(needle); at !== -1; at = lower.indexOf(needle, i)) {
    if (at > i) out.push(text.slice(i, at))
    out.push(
      <mark
        key={at}
        data-json-match=""
        className="rounded-xs bg-yellow-300 text-black data-active:bg-orange-400 data-active:ring-1 data-active:ring-orange-600"
      >
        {text.slice(at, at + needle.length)}
      </mark>,
    )
    i = at + needle.length
  }
  out.push(text.slice(i))
  return out
}

function Primitive({ value, query }: { value: unknown; query: string }) {
  if (typeof value === 'string') {
    return (
      <span className="whitespace-pre-wrap break-all text-emerald-700 dark:text-emerald-400">
        "<Highlight text={value} query={query} />"
      </span>
    )
  }
  const color =
    typeof value === 'number'
      ? 'text-blue-700 dark:text-blue-400'
      : typeof value === 'boolean'
        ? 'text-amber-700 dark:text-amber-400'
        : 'text-muted-foreground'
  return (
    <span className={color}>
      <Highlight text={primitiveText(value)} query={query} />
    </span>
  )
}

// One-line summary of a folded container, like the browser console: {id: "abc", role: "user", …}
function preview(v: Container): string {
  if (Array.isArray(v)) return `Array(${v.length})`
  const short = (x: unknown) => {
    if (Array.isArray(x)) return `Array(${x.length})`
    if (isContainer(x)) return '{…}'
    if (typeof x === 'string') return JSON.stringify(x.length > 24 ? `${x.slice(0, 24)}…` : x)
    return primitiveText(x)
  }
  const list = Object.entries(v)
  const shown = list.slice(0, 4).map(([k, x]) => `${k}: ${short(x)}`)
  return `{${shown.join(', ')}${list.length > 4 ? ', …' : ''}}`
}

export type TreeState = {
  query: string
  autoOpen: Set<string>
  overrides: Map<string, boolean>
  defaultDepth: number
  onToggle: (path: string, open: boolean) => void
}

type NodeProps = {
  name?: string
  isIndex?: boolean
  value: unknown
  path: string
  depth: number
  state: TreeState
}

export function JsonNode({ name, isIndex, value, path, depth, state }: NodeProps) {
  const label = name !== undefined && (
    <span className={isIndex ? 'text-muted-foreground' : 'text-purple-700 dark:text-purple-400'}>
      <Highlight text={name} query={isIndex ? '' : state.query} />
      <span className="text-muted-foreground">: </span>
    </span>
  )

  if (!isContainer(value)) {
    return (
      <div className="pl-3.5">
        {label}
        <Primitive value={value} query={state.query} />
      </div>
    )
  }

  // A manual click wins; otherwise open when a search hit is inside, or when shallow enough.
  const open = state.overrides.get(path) ?? (state.autoOpen.has(path) || depth < state.defaultDepth)
  const isArray = Array.isArray(value)
  return (
    <div>
      <button
        type="button"
        onClick={() => state.onToggle(path, !open)}
        className="flex w-full items-start rounded-sm text-left hover:bg-muted/70"
      >
        <ChevronRightIcon
          className={cn('mt-0.75 size-3 shrink-0 text-muted-foreground transition-transform', open && 'rotate-90')}
        />
        <span className="min-w-0 truncate">
          {label}
          <span className="text-muted-foreground">
            {open ? (isArray ? `Array(${value.length})` : 'Object') : preview(value)}
          </span>
        </span>
      </button>
      {open && (
        <div className="ml-1.5 border-l border-border/60 pl-1.5">
          {entries(value).map(([key, child]) => (
            <JsonNode
              key={key}
              name={key}
              isIndex={isArray}
              value={child}
              path={path + SEP + key}
              depth={depth + 1}
              state={state}
            />
          ))}
        </div>
      )}
    </div>
  )
}
