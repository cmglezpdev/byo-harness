import { BrainIcon, CheckIcon, LayoutGridIcon, SearchIcon } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { Effort, ModelInfo } from '@/lib/models'
import { ProviderIcon } from '@/lib/provider-icons'
import { cn } from '@/lib/utils'

export interface ModelChoice {
  model: string
  effort: Effort
}

export const EFFORT_LABELS: Record<Effort, string> = {
  none: 'None',
  minimal: 'Minimal',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'Extra High',
  max: 'Max',
}

const STORAGE_KEY = 'model-choice'

function load(): Partial<ModelChoice> {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
  } catch {
    return {}
  }
}

/** Keeps a valid model + effort pair, remembered across reloads. */
export function useModelChoice(models: ModelInfo[]) {
  const [saved, setSaved] = useState(load)

  const current = models.find((m) => m.id === saved.model) ?? models[0]
  const effort =
    current && saved.effort && current.efforts.includes(saved.effort) ? saved.effort : current?.defaultEffort

  useEffect(() => {
    if (!current || !effort) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ model: current.id, effort }))
    } catch {}
  }, [current, effort])

  return {
    current,
    effort,
    setChoice: (next: Partial<ModelChoice>) => setSaved((s) => ({ ...s, ...next })),
  }
}

/**
 * Trigger next to the send button. The popover has a provider rail, a searchable model list,
 * the reasoning efforts of the selected model, and a footer slot (permissions).
 */
export function ModelPicker({
  models,
  current,
  effort,
  onChange,
  footer,
}: {
  models: ModelInfo[]
  current: ModelInfo
  effort: Effort
  onChange: (next: Partial<ModelChoice>) => void
  footer?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [provider, setProvider] = useState<string>()
  const [query, setQuery] = useState('')

  const providers = useMemo(() => [...new Set(models.map((m) => m.provider))], [models])
  const visible = models.filter(
    (m) =>
      (!provider || m.provider === provider) &&
      `${m.label} ${m.provider}`.toLowerCase().includes(query.trim().toLowerCase()),
  )

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className="flex h-8 items-center gap-1.5 rounded-md px-2 text-sm hover:bg-muted data-popup-open:bg-muted">
        <ProviderIcon provider={current.provider} />
        <span className="font-medium">{current.label}</span>
        <span className="text-muted-foreground">{EFFORT_LABELS[effort]}</span>
      </PopoverTrigger>

      <PopoverContent
        side="top"
        align="end"
        sideOffset={8}
        className="w-[min(40rem,calc(100vw-2rem))] gap-0 overflow-hidden p-0"
      >
        <div className="flex h-80 min-h-0">
          {/* Provider rail */}
          <nav className="flex w-12 shrink-0 flex-col items-center gap-1 border-r py-2" aria-label="Providers">
            <RailButton active={!provider} label="All providers" onClick={() => setProvider(undefined)}>
              <LayoutGridIcon className="size-4" />
            </RailButton>
            {providers.map((p) => (
              <RailButton key={p} active={provider === p} label={p} onClick={() => setProvider(p)}>
                <ProviderIcon provider={p} />
              </RailButton>
            ))}
          </nav>

          {/* Search + models */}
          <div className="flex min-w-0 flex-1 flex-col border-r">
            <label className="flex items-center gap-2 border-b px-3 py-2.5">
              <SearchIcon className="size-4 text-muted-foreground" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search models…"
                className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
            </label>
            <ul className="min-h-0 flex-1 overflow-y-auto p-1.5" role="listbox" aria-label="Models">
              {visible.map((m) => {
                const selected = m.id === current.id
                return (
                  <li key={m.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => onChange({ model: m.id })}
                      className={cn(
                        'flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm hover:bg-muted',
                        selected && 'bg-muted',
                      )}
                    >
                      <ProviderIcon provider={m.provider} />
                      <span className="truncate">{m.label}</span>
                      {selected && <CheckIcon className="size-4 text-muted-foreground" />}
                      <span className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">
                        ${m.price.input} / ${m.price.output}
                      </span>
                    </button>
                  </li>
                )
              })}
              {visible.length === 0 && (
                <li className="px-2.5 py-6 text-center text-sm text-muted-foreground">No models match.</li>
              )}
            </ul>
          </div>

          {/* Reasoning effort of the selected model */}
          <div className="flex w-44 shrink-0 flex-col">
            <div className="flex items-center justify-between gap-2 border-b px-3 py-2.5 text-sm">
              <span title="Reasoning" className="text-muted-foreground">
                <BrainIcon aria-hidden="true" className="size-4" />
                <span className="sr-only">Reasoning</span>
              </span>
              <span className="truncate text-xs text-muted-foreground">{current.label}</span>
            </div>
            <ul className="flex-1 overflow-y-auto p-1.5" role="listbox" aria-label="Reasoning effort">
              {current.efforts.map((e) => (
                <li key={e}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={e === effort}
                    onClick={() => {
                      onChange({ effort: e })
                      setOpen(false)
                    }}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-sm hover:bg-muted"
                  >
                    {EFFORT_LABELS[e]}
                    {e === effort && <CheckIcon className="size-4" />}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {footer && (
          <div className="flex items-center justify-between border-t px-3 py-2">
            <span className="text-xs text-muted-foreground">Prices: USD per 1M tokens, in / out</span>
            {footer}
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}

function RailButton({
  active,
  label,
  onClick,
  children,
}: {
  active: boolean
  label: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      onClick={onClick}
      className={cn(
        'relative flex size-9 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground',
        active && 'bg-muted text-foreground',
      )}
    >
      {active && <span className="absolute top-1.5 bottom-1.5 -left-1.5 w-0.5 rounded-full bg-primary" />}
      {children}
    </button>
  )
}
