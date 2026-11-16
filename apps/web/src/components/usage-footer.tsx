import { MessageFooter } from '@/components/ui/message'
import type { ChatMetadata, ModelInfo } from '@/lib/models'

const n = (v: number) => v.toLocaleString()

function formatCost(usd: number) {
  if (usd === 0) return '$0'
  return usd < 0.01 ? `$${usd.toFixed(5)}` : `$${usd.toFixed(4)}`
}

/** Model, effort, tokens and estimated cost for one assistant turn. */
export function UsageFooter({ metadata, models }: { metadata?: ChatMetadata; models: ModelInfo[] }) {
  if (!metadata?.model) return null
  const label = models.find((m) => m.id === metadata.model)?.label ?? metadata.model
  const u = metadata.usage

  return (
    <MessageFooter className="flex-wrap gap-x-2 gap-y-0.5 px-0 font-normal tabular-nums">
      <span>
        {label} · {metadata.effort}
      </span>
      {u && (
        <>
          <span title="Input tokens: full price + cache read + cache write">
            in {n(u.inputTokens)} (cache read {n(u.cacheReadTokens)} · write {n(u.cacheWriteTokens)})
          </span>
          <span title="Output tokens, including reasoning">
            out {n(u.outputTokens)} (reasoning {n(u.reasoningTokens)})
          </span>
          <span title="Estimated from base-tier prices">~{formatCost(u.costUsd)}</span>
        </>
      )}
    </MessageFooter>
  )
}
