import { isToolUIPart, type ChatStatus } from 'ai'
import { CircleAlertIcon, CircleCheckIcon, LoaderCircleIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Streamdown } from 'streamdown'
import { ReasoningBlock } from '@/components/reasoning-block'
import { ToolCall, type ApprovalResponse } from '@/components/tool-call'
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from '@/components/ui/trace'
import type { ChatMessage } from '@/lib/models'
import { toolState } from '@/lib/tool-state'

function ActivityTrace({ active, waiting, failed, count, children }: {
  active: boolean
  waiting: boolean
  failed: boolean
  count: number
  children: ReactNode
}) {
  const [disclosure, setDisclosure] = useState({ active, open: active })
  // Reset the disclosure when execution starts or finishes, while allowing manual toggles.
  if (disclosure.active !== active) setDisclosure({ active, open: active })

  const Icon = active ? LoaderCircleIcon : failed ? CircleAlertIcon : CircleCheckIcon
  const label = waiting ? 'Awaiting approval'
    : active ? 'Working…'
      : `Worked through ${count} step${count === 1 ? '' : 's'}`

  return (
    <Trace>
      <TraceCollapsible
        open={disclosure.open}
        onOpenChange={(open) => setDisclosure({ active, open })}
      >
        <TraceCollapsibleTrigger>
          <TraceLine status={waiting ? 'pending' : active ? 'running' : failed ? 'error' : undefined}>
            <TraceIcon><Icon className={active && !waiting ? 'animate-spin motion-reduce:animate-none' : undefined} /></TraceIcon>
            <TraceTitle>{label}</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent keepMounted className="space-y-3">
          {children}
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
}

export function AssistantResponse({ message, status, onApprovalResponse }: {
  message: ChatMessage
  status: ChatStatus
  onApprovalResponse: (response: ApprovalResponse) => void
}) {
  const streaming = status === 'streaming'
  const steps = message.parts.filter((part) => isToolUIPart(part) || part.type === 'reasoning')
  const waiting = steps.some((part) => isToolUIPart(part) && part.state === 'approval-requested')
  const active = status === 'submitted' || streaming || waiting
  const failed = steps.some((part) => {
    if (!isToolUIPart(part)) return false
    const state = toolState(part, status)
    return state === 'error' || state === 'interrupted'
  })

  return (
    <>
      {steps.length > 0 && (
        <ActivityTrace active={active} waiting={waiting} failed={failed} count={steps.length}>
          {steps.map((part, index) => isToolUIPart(part) ? (
            <ToolCall key={part.toolCallId} part={part} status={status} onApprovalResponse={onApprovalResponse} />
          ) : (
            <ReasoningBlock key={index} text={part.text} streaming={streaming && part.state === 'streaming'} />
          ))}
        </ActivityTrace>
      )}
      {message.parts.map((part, index) => part.type === 'text' ? (
        <Streamdown key={index} isAnimating={streaming && part.state === 'streaming'}>
          {part.text}
        </Streamdown>
      ) : null)}
    </>
  )
}
