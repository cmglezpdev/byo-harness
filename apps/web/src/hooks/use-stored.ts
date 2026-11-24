import { useEffect, useState } from 'react'

function readStored<T>(key: string, fallback: T, accept: (value: unknown) => value is T): T {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return fallback
    const value: unknown = JSON.parse(raw)
    return accept(value) ? value : fallback
  } catch {
    return fallback
  }
}

export function useStored<T>(key: string, fallback: T, accept = (_value: unknown): _value is T => true) {
  const [value, setValue] = useState(() => readStored(key, fallback, accept))
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {}
  }, [key, value])
  return [value, setValue] as const
}

export function useStoredToggle(key: string, initial: boolean) {
  const [open, setOpen] = useStored(key, initial)
  return [open, () => setOpen((prev) => !prev)] as const
}
