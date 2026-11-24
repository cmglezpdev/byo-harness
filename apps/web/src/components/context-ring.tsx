import { InputGroupButton } from '@/components/ui/input-group'
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

const SIZE = 16
const STROKE = 2
const RADIUS = (SIZE - STROKE) / 2
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

const n = (v: number) => v.toLocaleString()

interface ContextRingProps {
  usedTokens?: number
  maxTokens: number
}

export function ContextRing({ usedTokens, maxTokens }: ContextRingProps) {
  const used = usedTokens ?? 0
  const ratio = maxTokens > 0 ? Math.min(used / maxTokens, 1) : 0
  const percent = ratio * 100

  const tone = ratio >= 0.9 ? 'text-destructive' : ratio >= 0.7 ? 'text-amber-500' : 'text-foreground'

  return (
    <Popover>
      <PopoverTrigger
        render={<InputGroupButton size="icon-sm" variant="ghost" aria-label="Context usage" title="Context usage" />}
      >
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} className="-rotate-90" aria-hidden>
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth={STROKE}
            className="text-muted-foreground/25"
          />
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={CIRCUMFERENCE * (1 - ratio)}
            className={cn('transition-[stroke-dashoffset,color] duration-700 ease-out', tone)}
          />
        </svg>
      </PopoverTrigger>
      <PopoverContent align="end" side="top" sideOffset={8} className="w-64 gap-3 p-4 font-normal tabular-nums">
        <div>
          <PopoverTitle>Context window</PopoverTitle>
          <PopoverDescription>
            {usedTokens === undefined ? 'Available after the first response.' : `${percent.toFixed(1)}% used`}
          </PopoverDescription>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className={cn('h-full rounded-full bg-current transition-[width] duration-700 ease-out', tone)}
            style={{ width: `${percent}%` }}
          />
        </div>
        <dl className="space-y-1.5 text-xs">
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">Used</dt><dd>{n(used)}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">Left</dt><dd>{n(Math.max(maxTokens - used, 0))}</dd>
          </div>
          <div className="flex justify-between gap-4 font-medium">
            <dt>Window</dt><dd>{n(maxTokens)}</dd>
          </div>
        </dl>
      </PopoverContent>
    </Popover>
  )
}
