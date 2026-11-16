import { getToolName, type DynamicToolUIPart, type ToolUIPart } from 'ai'
import { FilePenIcon, FileTextIcon, TerminalIcon, WrenchIcon } from 'lucide-react'
import {
  CodeBlock,
  CodeBlockContent,
  CodeBlockHeader,
  CodeBlockTitle,
} from '@/components/ui/code-block'
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from '@/components/ui/trace'

type ToolPart = ToolUIPart | DynamicToolUIPart

function formatValue(value: unknown): string {
  if (typeof value === 'string') return value
  return JSON.stringify(value, null, 2) ?? ''
}

function toolFailed(output: unknown): boolean {
  return typeof output === 'object' && output !== null && 'isError' in output && output.isError === true
}

function outputText(output: unknown): string {
  if (typeof output === 'object' && output !== null && 'content' in output) {
    return formatValue(output.content)
  }
  return formatValue(output)
}

function toolState(part: ToolPart, streaming: boolean) {
  switch (part.state) {
    case 'input-streaming':
    case 'input-available':
      return streaming ? 'running' : 'interrupted'
    case 'approval-requested':
      return 'approval'
    case 'approval-responded':
      return part.approval.approved ? (streaming ? 'running' : 'interrupted') : 'denied'
    case 'output-denied':
      return 'denied'
    case 'output-error':
      return 'error'
    case 'output-available':
      if (toolFailed(part.output)) return 'error'
      return part.preliminary && streaming ? 'running' : 'completed'
    default: {
      const exhaustive: never = part
      return exhaustive
    }
  }
}

export function ToolCall({ part, streaming }: { part: ToolPart; streaming: boolean }) {
  const name = getToolName(part)
  const state = toolState(part, streaming)
  const input = part.input
  const summary = typeof input === 'object' && input !== null
    ? ('command' in input && typeof input.command === 'string' ? input.command
      : 'path' in input && typeof input.path === 'string' ? input.path : name)
    : name
  const Icon = name === 'bash' ? TerminalIcon
    : name === 'read_file' ? FileTextIcon
      : name === 'write_file' ? FilePenIcon : WrenchIcon
  const label = {
    running: 'Running',
    interrupted: 'Interrupted',
    approval: 'Awaiting approval for',
    denied: 'Denied',
    error: 'Failed',
    completed: 'Completed',
  }[state]
  const line = (
    <TraceLine status={state === 'running' ? 'running'
      : state === 'error' || state === 'interrupted' ? 'error'
        : state === 'approval' ? 'pending' : undefined}>
      <TraceIcon><Icon /></TraceIcon>
      <TraceTitle title={`${name}: ${summary}`}>{label} {summary}</TraceTitle>
    </TraceLine>
  )

  if (part.state !== 'output-available' && part.state !== 'output-error') {
    return <Trace>{line}</Trace>
  }

  const output = part.state === 'output-error' ? part.errorText : outputText(part.output)
  return (
    <Trace>
      <TraceCollapsible>
        <TraceCollapsibleTrigger>{line}</TraceCollapsibleTrigger>
        <TraceCollapsibleContent className="space-y-2">
          {input !== undefined && (
            <CodeBlock size="sm">
              <CodeBlockHeader><CodeBlockTitle>Input</CodeBlockTitle></CodeBlockHeader>
              <CodeBlockContent wrap className="max-h-64">{formatValue(input)}</CodeBlockContent>
            </CodeBlock>
          )}
          <CodeBlock size="sm" variant={state === 'error' ? 'destructive' : 'default'}>
            <CodeBlockHeader>
              <CodeBlockTitle>{state === 'error' ? 'Error' : 'Output'}</CodeBlockTitle>
            </CodeBlockHeader>
            <CodeBlockContent wrap className="max-h-64">{output || 'No output.'}</CodeBlockContent>
          </CodeBlock>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
}
