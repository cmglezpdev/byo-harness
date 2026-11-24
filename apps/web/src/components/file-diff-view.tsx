import { useMemo } from 'react'
import { CodeBlock, CodeBlockContent, CodeBlockHeader, CodeBlockTitle } from '@/components/ui/code-block'
import { fileDiffRows, type DiffRow } from '@/lib/file-diff'
import type { FileWritePreview } from '@/lib/types'
import { cn } from '@/lib/utils'

type Diff = Extract<FileWritePreview, { kind: 'diff' }>

const ROW_STYLE: Record<DiffRow['kind'], { row?: string; sign?: string; changed?: string; marker?: string }> = {
  added: {
    row: 'bg-emerald-500/10',
    sign: 'text-emerald-700 dark:text-emerald-300',
    changed: 'bg-emerald-500/25',
    marker: '+',
  },
  removed: { row: 'bg-destructive/10', sign: 'text-destructive', changed: 'bg-destructive/25', marker: '−' },
  context: {},
  note: { row: 'text-muted-foreground' },
}

function title({ binary, isNew }: Diff) {
  if (binary) return 'Replace binary file with text'
  return isNew ? 'New file' : 'Proposed changes'
}

function emptyMessage({ binary, isNew }: Diff) {
  if (binary) return 'Replace binary file with an empty file.'
  return isNew ? 'New empty file.' : 'No content changes.'
}

export function FileDiffView({ diff }: { diff: Diff }) {
  const rows = useMemo(() => fileDiffRows(diff.hunks), [diff.hunks])
  if (rows.length === 0) return <p className="text-muted-foreground">{emptyMessage(diff)}</p>

  return (
    <CodeBlock size="sm" className="w-full">
      <CodeBlockHeader>
        <CodeBlockTitle>{title(diff)}</CodeBlockTitle>
      </CodeBlockHeader>
      <CodeBlockContent wrap className="max-h-64" aria-label="Proposed file diff">
        {rows.map((row, index) => {
          const style = ROW_STYLE[row.kind]
          return (
            <span key={index} className={cn('grid grid-cols-[5ch_2ch_minmax(0,1fr)]', style.row)}>
              <span className="select-none pr-2 text-right tabular-nums text-muted-foreground">{row.line}</span>
              <span className={cn('select-none', style.sign)}>{style.marker}</span>
              <span className="min-w-0">
                {row.fragments?.map((fragment, i) => (
                  <span key={i} className={fragment.changed ? style.changed : undefined}>{fragment.text}</span>
                )) ?? row.text}
              </span>
            </span>
          )
        })}
      </CodeBlockContent>
    </CodeBlock>
  )
}
