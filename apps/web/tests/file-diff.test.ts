import assert from 'node:assert/strict'
import { test } from 'node:test'
import { structuredPatch } from 'diff'
import { fileDiffRows } from '../src/lib/file-diff.ts'

function preview(before: string, after: string) {
  return fileDiffRows(structuredPatch('', '', before, after, undefined, undefined, { context: 1 }).hunks)
}

test('a word change keeps both numbered lines and highlights only the changed text', () => {
  const rows = preview('# Ted\n\nA comedy prequel.\n', '# Ted\n\nA comedic prequel.\n')
  assert.deepEqual(rows.map(({ kind, line }) => [kind, line]), [
    ['context', 2], ['removed', 3], ['added', 3],
  ])
  assert.deepEqual(rows[1].fragments, [
    { text: 'A ', changed: false }, { text: 'comedy', changed: true }, { text: ' prequel.', changed: false },
  ])
  assert.deepEqual(rows[2].fragments, [
    { text: 'A ', changed: false }, { text: 'comedic', changed: true }, { text: ' prequel.', changed: false },
  ])
})

test('an inserted line stays a full-line change and advances the context line number', () => {
  assert.deepEqual(preview('start\nend\n', 'start\ninserted\nend\n'), [
    { kind: 'context', line: 1, text: 'start' },
    { kind: 'added', line: 2, text: 'inserted' },
    { kind: 'context', line: 3, text: 'end' },
  ])
})

test('a replacement across line breaks preserves literal whitespace and end-of-file notes', () => {
  const rows = preview('keep\nold  two words\nlast', 'keep\nnew two\nwords\nlast!')
  const changes = rows.filter(({ kind }) => kind === 'added' || kind === 'removed')
  for (const row of changes) {
    assert.equal(row.fragments?.map(({ text }) => text).join(''), row.text)
  }
  assert.equal(rows.filter(({ kind }) => kind === 'note').length, 2)
  assert.deepEqual(changes.map(({ line }) => line), [2, 3, 2, 3, 4])
})
