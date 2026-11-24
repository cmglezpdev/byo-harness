import { getToolName, type ChatStatus } from 'ai'
import { FilePenIcon, FileTextIcon, TerminalIcon, WrenchIcon, type LucideIcon } from 'lucide-react'
import { FileDiffView } from '@/components/file-diff-view'
import { Button } from '@/components/ui/button'
import { CodeBlock, CodeBlockContent, CodeBlockHeader, CodeBlockTitle } from '@/components/ui/code-block'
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
import { parseFileWritePreview } from '@/lib/file-diff'
import { toolState, type ToolPart, type ToolState } from '@/lib/tool-state'

export type ApprovalResponse = { id: string; approved: boolean }

const TOOLS: Record<string, { icon: LucideIcon; verb: string }> = {
  bash: { icon: TerminalIcon, verb: 'Run' },
  read_file: { icon: FileTextIcon, verb: 'Read' },
  write_file: { icon: FilePenIcon, verb: 'Write' },
}

const STATE_LABEL: Record<ToolState, string> = {
  running: 'Running',
  approved: 'Approved',
  interrupted: 'Interrupted',
  approval: 'Awaiting approval for',
  denied: 'Denied',
  error: 'Failed',
  completed: 'Completed',
}

const TRACE_STATUS: Partial<Record<ToolState, 'running' | 'error' | 'pending'>> = {
  running: 'running',
  error: 'error',
  interrupted: 'error',
  approval: 'pending',
  approved: 'pending',
}

const formatValue = (value: unknown) => (typeof value === 'string' ? value : (JSON.stringify(value, null, 2) ?? ''))

function outputText(output: unknown) {
  const isResult = typeof output === 'object' && output !== null && 'content' in output
  return formatValue(isResult ? output.content : output)
}

function inputSummary(input: unknown, fallback: string) {
  if (typeof input !== 'object' || input === null) return fallback
  if ('command' in input && typeof input.command === 'string') return input.command
  if ('path' in input && typeof input.path === 'string') return input.path
  return fallback
}

function ApprovalRequest({ part, name, summary, icon: Icon, onRespond }: {
  part: Extract<ToolPart, { state: 'approval-requested' }>
  name: string
  summary: string
  icon: LucideIcon
  onRespond?: (response: ApprovalResponse) => void
}) {
  const { id, requestReason } = part.approval
  const isWrite = name === 'write_file'
  const preview = isWrite ? parseFileWritePreview(requestReason) : undefined
  const canApprove = !isWrite || preview?.kind === 'diff'

  return (
    <Item variant="outline" size="sm" className="flex-nowrap items-start">
      <ItemMedia variant="icon"><Icon /></ItemMedia>
      <ItemContent className="min-w-0 gap-2">
        <ItemTitle className="w-full min-w-0 break-all">
          {TOOLS[name]?.verb ?? `Call ${name}`} <code className="font-mono">{summary}</code>?
        </ItemTitle>
        {preview?.kind === 'diff' && <FileDiffView diff={preview} />}
        {isWrite && preview?.kind !== 'diff' && (
          <p className="text-destructive">
            {preview?.message ?? 'Diff unavailable. Deny this request and ask for the write again.'}
          </p>
        )}
        {!isWrite && part.input !== undefined && (
          <CodeBlock size="sm" className="w-full">
            <CodeBlockContent wrap className="max-h-48">{formatValue(part.input)}</CodeBlockContent>
          </CodeBlock>
        )}
      </ItemContent>
      <ItemActions>
        <Button size="sm" variant="ghost" onClick={() => onRespond?.({ id, approved: false })}>Deny</Button>
        <Button size="sm" disabled={!canApprove} onClick={() => onRespond?.({ id, approved: true })}>Approve</Button>
      </ItemActions>
    </Item>
  )
}

export function ToolCall({ part, status, onApprovalResponse }: {
  part: ToolPart
  status: ChatStatus
  onApprovalResponse?: (response: ApprovalResponse) => void
}) {
  const name = getToolName(part)
  const state = toolState(part, status)
  const summary = inputSummary(part.input, name)
  const Icon = TOOLS[name]?.icon ?? WrenchIcon

  if (part.state === 'approval-requested') {
    return <ApprovalRequest part={part} name={name} summary={summary} icon={Icon} onRespond={onApprovalResponse} />
  }

  const line = (
    <TraceLine status={TRACE_STATUS[state]}>
      <TraceIcon><Icon /></TraceIcon>
      <TraceTitle title={`${name}: ${summary}`}>{STATE_LABEL[state]} {summary}</TraceTitle>
    </TraceLine>
  )

  if (part.state !== 'output-available' && part.state !== 'output-error') return <Trace>{line}</Trace>

  const failed = state === 'error'
  const output = part.state === 'output-error' ? part.errorText : outputText(part.output)
  return (
    <Trace>
      <TraceCollapsible>
        <TraceCollapsibleTrigger>{line}</TraceCollapsibleTrigger>
        <TraceCollapsibleContent className="space-y-2">
          {part.input !== undefined && (
            <CodeBlock size="sm">
              <CodeBlockHeader><CodeBlockTitle>Input</CodeBlockTitle></CodeBlockHeader>
              <CodeBlockContent wrap className="max-h-64">{formatValue(part.input)}</CodeBlockContent>
            </CodeBlock>
          )}
          <CodeBlock size="sm" variant={failed ? 'destructive' : 'default'}>
            <CodeBlockHeader><CodeBlockTitle>{failed ? 'Error' : 'Output'}</CodeBlockTitle></CodeBlockHeader>
            <CodeBlockContent wrap className="max-h-64">{output || 'No output.'}</CodeBlockContent>
          </CodeBlock>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
}
