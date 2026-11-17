import { BrainIcon, ChartNoAxesColumnIncreasingIcon } from 'lucide-react'
import { EFFORT_LABELS } from '@/components/model-picker'
import { Button } from '@/components/ui/button'
import { MessageFooter } from '@/components/ui/message'
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import type { ChatMetadata, ModelInfo } from '@/lib/models'

const n = (v: number) => v.toLocaleString()

function formatCost(usd: number) {
  if (usd === 0) return '$0'
  return `$${usd.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 8 })}`
}

export function UsageFooter({ metadata, models }: { metadata?: ChatMetadata; models: ModelInfo[] }) {
  if (!metadata?.model || !metadata.usage) return null
  const label = models.find((m) => m.id === metadata.model)?.label ?? metadata.model
  const u = metadata.usage

  const categories = u ? [
    { label: 'Uncached input', tokens: u.noCacheTokens, color: 'bg-sky-500' },
    { label: 'Cache read', tokens: u.cacheReadTokens, color: 'bg-emerald-500' },
    { label: 'Cache write', tokens: u.cacheWriteTokens, color: 'bg-amber-500' },
  ] : []
  const source = u?.costSource === 'gateway' ? 'Reported by AI Gateway'
    : u.costSource === 'mixed' ? 'Gateway + estimated steps' : 'Estimated from base-tier prices'

  return (
    <MessageFooter className="px-0">
      <Popover>
        <PopoverTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Message usage and cost" title="Usage and cost" />}>
          <ChartNoAxesColumnIncreasingIcon />
        </PopoverTrigger>
        <PopoverContent align="start" side="top" sideOffset={8} className="max-h-[80dvh] w-80 max-w-[calc(100vw-2rem)] gap-4 overflow-y-auto p-4 font-normal tabular-nums">
          <div>
            <PopoverTitle>{label}</PopoverTitle>
            <PopoverDescription className="flex items-center gap-1">
              <span title="Reasoning">
                <BrainIcon aria-hidden="true" className="size-4" />
                <span className="sr-only">Reasoning:</span>
              </span>
              {metadata.effort ? EFFORT_LABELS[metadata.effort] : 'Unavailable'}
            </PopoverDescription>
          </div>
          {u ? <>
            <div className="space-y-2">
              <div className="flex justify-between font-medium"><span>Input tokens</span><span>{n(u.inputTokens)}</span></div>
              <div aria-hidden="true" className="flex h-2 overflow-hidden rounded-full bg-muted">
                {categories.map((c) => <span key={c.label} className={c.color} style={{ width: `${u.inputTokens > 0 ? c.tokens / u.inputTokens * 100 : 0}%` }} />)}
              </div>
              <dl className="space-y-1.5 text-xs">
                {categories.map((c) => <div key={c.label} className="flex items-center justify-between gap-4">
                  <dt className="flex items-center gap-2 text-muted-foreground"><span aria-hidden="true" className={`size-2 rounded-full ${c.color}`} />{c.label}</dt>
                  <dd>{n(c.tokens)}</dd>
                </div>)}
              </dl>
            </div>
            <dl className="space-y-1.5">
              <div className="flex justify-between font-medium"><dt>Output tokens</dt><dd>{n(u.outputTokens)}</dd></div>
              <div className="flex justify-between pl-3 text-xs text-muted-foreground">
                <dt title="Reasoning"><BrainIcon aria-hidden="true" className="size-3" /><span className="sr-only">Reasoning</span></dt>
                <dd>{n(u.reasoningTokens)}</dd>
              </div>
              <div className="flex justify-between border-t pt-2 font-medium" title="Input + output across all calls in this turn. This is consumption, not context size.">
                <dt>Total tokens</dt><dd>{n(u.inputTokens + u.outputTokens)}</dd>
              </div>
            </dl>
            <div className="border-t pt-3">
              <div className="flex justify-between font-medium"><span>Turn cost · USD</span><span>{u.costSource !== 'gateway' && '~'}{formatCost(u.costUsd)}</span></div>
              <p className="mt-1 text-xs text-muted-foreground">{source}</p>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Totals for this turn{u.steps > 0 ? ` · ${u.steps} model call${u.steps === 1 ? '' : 's'}` : ''}. Cache writes store input for reuse. Reasoning is included in output, not charged twice.
            </p>
            {metadata.stepUsage && metadata.stepUsage.length > 0 && (
              <details className="border-t pt-3 text-xs">
                <summary className="cursor-pointer font-medium">Per-call usage</summary>
                <p className="mt-2 text-muted-foreground">Each entry is a completed model call. Input not read from cache includes cache writes and uncached input.</p>
                <div className="mt-3 space-y-3">
                  {metadata.stepUsage.map(({ finishReason, usage: step }, i) => (
                    <div key={i} className="space-y-4 rounded-md border p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">Call {i + 1}</span>
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">{finishReason}</span>
                      </div>
                      <dl className="space-y-4">
                        <div>
                          <dt className="flex justify-between gap-4 font-medium">
                            <span>Input tokens</span><span>{n(step.inputTokens)}</span>
                          </dt>
                          <dd className="mt-2 border-l pl-3">
                            <dl className="space-y-1.5 text-[11px]">
                              {[
                                ['Uncached input', n(step.noCacheTokens)],
                                ['Cache read', n(step.cacheReadTokens)],
                                ['Cache write', n(step.cacheWriteTokens)],
                                ['Input not read from cache', n(step.inputTokens - step.cacheReadTokens)],
                              ].map(([name, value]) => (
                                <div key={name} className="flex justify-between gap-3">
                                  <dt className="text-muted-foreground">{name}</dt><dd>{value}</dd>
                                </div>
                              ))}
                            </dl>
                          </dd>
                        </div>
                        <div>
                          <dt className="flex justify-between gap-4 font-medium">
                            <span>Output tokens</span><span>{n(step.outputTokens)}</span>
                          </dt>
                          <dd className="mt-2 border-l pl-3">
                            <dl className="text-[11px]">
                              <div className="flex justify-between gap-3">
                                <dt title="Reasoning" className="text-muted-foreground"><BrainIcon aria-hidden="true" className="size-3" /><span className="sr-only">Reasoning</span></dt><dd>{n(step.reasoningTokens)}</dd>
                              </div>
                            </dl>
                          </dd>
                        </div>
                      </dl>
                      <div className="border-t pt-3">
                        <dl className="space-y-1.5 font-medium">
                          <div className="flex justify-between gap-4">
                            <dt>Total tokens</dt><dd>{n(step.inputTokens + step.outputTokens)}</dd>
                          </div>
                          <div className="flex justify-between gap-4">
                            <dt>Cost · USD</dt><dd>{step.costSource !== 'gateway' && '~'}{formatCost(step.costUsd)}</dd>
                          </div>
                        </dl>
                        <p className="mt-2 text-[10px] text-muted-foreground">{step.costSource === 'gateway' ? 'Reported by AI Gateway' : 'Estimated from base-tier prices'}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </> : <p className="text-xs text-muted-foreground">Usage is available when the response finishes.</p>}
        </PopoverContent>
      </Popover>
    </MessageFooter>
  )
}
