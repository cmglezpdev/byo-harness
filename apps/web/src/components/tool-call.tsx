import { getToolName, type ChatStatus } from 'ai'
import { toolState, type ToolPart } from '@/lib/tool-state'
import { FilePenIcon, FileTextIcon, TerminalIcon, WrenchIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  CodeBlock,
  CodeBlockContent,
  CodeBlockHeader,
  CodeBlockTitle,
} from '@/components/ui/code-block'
import { Item, ItemActions, ItemContent, ItemMedia, ItemTitle } from '@/components/ui/item'
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from '@/components/ui/trace'

function formatValue(value: unknown): string {
  if (typeof value === 'string') return value
  return JSON.stringify(value, null, 2) ?? ''
}

function outputText(output: unknown): string {
  if (typeof output === 'object' && output !== null && 'content' in output) {
    return formatValue(output.content)
  }
  return formatValue(output)
}

const APPROVAL_VERB: Record<string, string> = { bash: 'Run', read_file: 'Read', write_file: 'Write' }

export type ApprovalResponse = { id: string; approved: boolean }

export function ToolCall({
  part,
  status,
  onApprovalResponse,
}: {
  part: ToolPart
  status: ChatStatus
  onApprovalResponse?: (response: ApprovalResponse) => void
}) {
  const name = getToolName(part)
  const state = toolState(part, status)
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
    approved: 'Approved',
    interrupted: 'Interrupted',
    approval: 'Awaiting approval for',
    denied: 'Denied',
    error: 'Failed',
    completed: 'Completed',
  }[state]
  const line = (
    <TraceLine status={state === 'running' ? 'running'
      : state === 'error' || state === 'interrupted' ? 'error'
        : state === 'approval' || state === 'approved' ? 'pending' : undefined}>
      <TraceIcon><Icon /></TraceIcon>
      <TraceTitle title={`${name}: ${summary}`}>{label} {summary}</TraceTitle>
    </TraceLine>
  )

  // The stream pauses here; answering resumes it (see sendAutomaticallyWhen in App).
  if (part.state === 'approval-requested') {
    const { id } = part.approval
    return (
      <Item variant="outline" size="sm" className="flex-nowrap items-start">
        <ItemMedia variant="icon"><Icon /></ItemMedia>
        <ItemContent className="min-w-0 gap-2">
          <ItemTitle className="w-full min-w-0 break-all">
            {APPROVAL_VERB[name] ?? `Call ${name}`} <code className="font-mono">{summary}</code>?
          </ItemTitle>
          {input !== undefined && (
            <CodeBlock size="sm" className="w-full">
              <CodeBlockContent wrap className="max-h-48">{formatValue(input)}</CodeBlockContent>
            </CodeBlock>
          )}
        </ItemContent>
        <ItemActions>
          <Button size="sm" variant="ghost" onClick={() => onApprovalResponse?.({ id, approved: false })}>
            Deny
          </Button>
          <Button size="sm" onClick={() => onApprovalResponse?.({ id, approved: true })}>
            Approve
          </Button>
        </ItemActions>
      </Item>
    )
  }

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
