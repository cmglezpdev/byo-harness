import { ArrowLeftRightIcon, ArrowRightIcon } from 'lucide-react'
import { ProviderIcon } from '@/components/provider-icon'
import type { ModelHandoff, ModelInfo } from '@/lib/types'

export function ContextHandoff({
  handoff,
  models,
  pending = false,
}: {
  handoff: ModelHandoff
  models: ModelInfo[]
  pending?: boolean
}) {
  const from = models.find((model) => model.id === handoff.from)
  const to = models.find((model) => model.id === handoff.to)

  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground sm:gap-3" role={pending ? 'status' : undefined}>
      <span aria-hidden="true" className="min-w-2 flex-1 border-t" />
      <div className="flex min-w-0 flex-wrap items-center justify-center gap-x-2 gap-y-1">
        <span className="inline-flex items-center gap-1.5">
          <ArrowLeftRightIcon aria-hidden="true" className="size-3.5" />
          {pending ? 'Context handoff pending' : 'Context handoff'}
        </span>
        <span className="inline-flex min-w-0 items-center gap-1">
          {from && <ProviderIcon provider={from.provider} />}
          <span className="wrap-anywhere">{from?.label ?? handoff.from}</span>
        </span>
        <ArrowRightIcon aria-label="to" role="img" className="size-3.5 shrink-0" />
        <span className="inline-flex min-w-0 items-center gap-1 text-foreground">
          {to && <ProviderIcon provider={to.provider} />}
          <span className="wrap-anywhere">{to?.label ?? handoff.to}</span>
        </span>
      </div>
      <span aria-hidden="true" className="min-w-2 flex-1 border-t" />
    </div>
  )
}
