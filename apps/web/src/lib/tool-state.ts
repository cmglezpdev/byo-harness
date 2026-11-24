import type { ChatStatus, DynamicToolUIPart, ToolUIPart } from 'ai'

export type ToolPart = ToolUIPart | DynamicToolUIPart

function toolFailed(output: unknown): boolean {
  return typeof output === 'object' && output !== null && 'isError' in output && output.isError === true
}

export type ToolState = 'running' | 'interrupted' | 'approval' | 'approved' | 'denied' | 'error' | 'completed'

export function toolState(part: ToolPart, status: ChatStatus): ToolState {
  const active = status === 'submitted' || status === 'streaming'
  switch (part.state) {
    case 'input-streaming':
    case 'input-available':
      return active ? 'running' : 'interrupted'
    case 'approval-requested':
      return 'approval'
    case 'approval-responded':
      return part.approval.approved ? (active ? 'running' : 'approved') : 'denied'
    case 'output-denied':
      return 'denied'
    case 'output-error':
      return 'error'
    case 'output-available':
      if (toolFailed(part.output)) return 'error'
      return part.preliminary && active ? 'running' : 'completed'
    default: {
      const exhaustive: never = part
      return exhaustive
    }
  }
}
