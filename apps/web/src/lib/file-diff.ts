import { diffWordsWithSpace } from 'diff'
import type { DiffHunk, FileWritePreview } from './types.ts'

type DiffFragment = { text: string; changed: boolean }

export type DiffRow = {
  kind: 'added' | 'removed' | 'context' | 'note'
  line: number | null
  text: string
  fragments?: DiffFragment[]
}

export function parseFileWritePreview(reason: string | undefined): FileWritePreview | undefined {
  if (!reason) return
  try {
    return JSON.parse(reason) as FileWritePreview
  } catch {
    return
  }
}

function highlightReplacement(removed: DiffRow[], added: DiffRow[]) {
  if (!removed.length || !added.length) return
  const parts = diffWordsWithSpace(
    removed.map((row) => row.text).join('\n'),
    added.map((row) => row.text).join('\n'),
    { timeout: 50 },
  )
  if (!parts) return

  for (const [side, rows] of [['removed', removed], ['added', added]] as const) {
    let line = 0
    for (const part of parts) {
      if (side === 'removed' ? part.added : part.removed) continue
      const changed = side === 'removed' ? part.removed : part.added
      for (const [offset, text] of part.value.split('\n').entries()) {
        if (offset > 0) line++
        if (text) (rows[line].fragments ??= []).push({ text, changed })
      }
    }
  }
}

function hunkRows(hunk: DiffHunk): DiffRow[] {
  let oldLine = hunk.oldStart
  let newLine = hunk.newStart
  let removed: DiffRow[] = []
  let added: DiffRow[] = []
  const closeReplacement = () => {
    highlightReplacement(removed, added)
    removed = []
    added = []
  }

  const rows = hunk.lines.map((line): DiffRow => {
    const text = line.slice(1)
    switch (line[0]) {
      case '+': {
        const row: DiffRow = { kind: 'added', text, line: newLine++ }
        added.push(row)
        return row
      }
      case '-': {
        const row: DiffRow = { kind: 'removed', text, line: oldLine++ }
        removed.push(row)
        return row
      }
      case '\\':
        return { kind: 'note', text: line, line: null }
      default:
        closeReplacement()
        oldLine++
        return { kind: 'context', text, line: newLine++ }
    }
  })
  closeReplacement()
  return rows
}

export const fileDiffRows = (hunks: DiffHunk[]) => hunks.flatMap(hunkRows)
