import { ChevronRightIcon } from 'lucide-react'

/** Reasoning as the provider returns it: full traces for some models, summaries or nothing for others. */
export function ReasoningBlock({ text, streaming }: { text: string; streaming: boolean }) {
  return (
    <details open={streaming || undefined} className="group/reasoning text-sm text-muted-foreground">
      <summary className="flex cursor-pointer list-none items-center gap-1 select-none">
        <ChevronRightIcon className="size-4 transition-transform group-open/reasoning:rotate-90" />
        {streaming ? 'Thinking…' : 'Reasoning'}
      </summary>
      <div className="mt-2 border-l-2 pl-3 whitespace-pre-wrap">
        {text || <span className="italic">The provider returned no reasoning text.</span>}
      </div>
    </details>
  )
}
