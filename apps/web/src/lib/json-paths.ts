export const ROOT = '$'

const SEP = '\u0000'

export type Container = Record<string, unknown> | unknown[]

export const childPath = (path: string, key: string) => path + SEP + key

export function isContainer(value: unknown): value is Container {
  return typeof value === 'object' && value !== null
}

export function entries(value: Container): [string, unknown][] {
  return Array.isArray(value) ? value.map((item, i) => [String(i), item]) : Object.entries(value)
}

export function primitiveText(value: unknown): string {
  if (typeof value === 'string') return value
  return String(value)
}

export function pathsWithMatches(value: unknown, query: string): Set<string> {
  const open = new Set<string>()
  const needle = query.toLowerCase()
  if (!needle) return open

  const walk = (node: unknown, path: string): boolean => {
    if (!isContainer(node)) return primitiveText(node).toLowerCase().includes(needle)
    let hit = false
    for (const [key, child] of entries(node)) {
      const keyHit = !Array.isArray(node) && key.toLowerCase().includes(needle)
      if (walk(child, childPath(path, key)) || keyHit) hit = true
    }
    if (hit) open.add(path)
    return hit
  }
  walk(value, ROOT)
  return open
}
