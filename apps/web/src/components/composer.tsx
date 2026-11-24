import { ArrowUpIcon, SquareIcon } from 'lucide-react'
import type { KeyboardEvent, ReactNode } from 'react'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from '@/components/ui/input-group'

export function Composer({ value, onChange, onSend, onStop, busy, canSend, controls }: {
  value: string
  onChange: (value: string) => void
  onSend: () => void
  onStop: () => void
  busy: boolean
  canSend: boolean
  controls?: ReactNode
}) {
  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
    e.preventDefault()
    onSend()
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); onSend() }}>
      <InputGroup>
        <InputGroupTextarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Message…"
          autoFocus
        />
        <InputGroupAddon align="block-end" className="justify-end gap-1">
          {controls}
          {busy ? (
            <InputGroupButton size="icon-sm" variant="default" onClick={onStop} aria-label="Stop">
              <SquareIcon />
            </InputGroupButton>
          ) : (
            <InputGroupButton size="icon-sm" variant="default" type="submit" disabled={!canSend} aria-label="Send">
              <ArrowUpIcon />
            </InputGroupButton>
          )}
        </InputGroupAddon>
      </InputGroup>
    </form>
  )
}
