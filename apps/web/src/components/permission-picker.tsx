import { ChevronUpIcon } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { PERMISSION_MODES } from '@/lib/permissions'
import type { PermissionMode } from '@/lib/types'
import { cn } from '@/lib/utils'

export function PermissionPicker({
  mode,
  onChange,
}: {
  mode: PermissionMode
  onChange: (mode: PermissionMode) => void
}) {
  const current = PERMISSION_MODES.find((m) => m.id === mode) ?? PERMISSION_MODES[0]!

  return (
    <Popover>
      <PopoverTrigger className="flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">
        <current.icon className="size-4" />
        {current.label}
        <ChevronUpIcon className="size-3.5" />
      </PopoverTrigger>
      <PopoverContent side="top" align="end" className="w-80 gap-3 p-3">
        <p className="text-xs font-medium text-muted-foreground">Permissions</p>
        <div role="radiogroup" aria-label="Permissions" className="grid grid-cols-3 rounded-md bg-muted p-0.5">
          {PERMISSION_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={m.id === mode}
              aria-label={m.label}
              title={m.label}
              onClick={() => onChange(m.id)}
              className={cn(
                'flex h-8 items-center justify-center rounded-[5px] text-muted-foreground transition-colors hover:text-foreground',
                m.id === mode && 'bg-background text-foreground shadow-sm',
              )}
            >
              <m.icon className="size-4" />
            </button>
          ))}
        </div>
        <div>
          <p className="font-medium">{current.label}</p>
          <p className="text-sm text-muted-foreground">{current.description}</p>
        </div>
      </PopoverContent>
    </Popover>
  )
}
