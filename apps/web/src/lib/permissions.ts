import { LockIcon, ShieldCheckIcon, ShieldOffIcon, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'

// Mirrors apps/server/src/domain/permissions.ts.
export type PermissionMode = 'supervised' | 'read-only' | 'full-access'

export const PERMISSION_MODES: { id: PermissionMode; label: string; description: string; icon: LucideIcon }[] = [
  {
    id: 'supervised',
    label: 'Supervised',
    description: 'Asks before every tool call.',
    icon: LockIcon,
  },
  {
    id: 'read-only',
    label: 'Read only',
    description: 'Reads freely; asks before writing files or running commands.',
    icon: ShieldCheckIcon,
  },
  {
    id: 'full-access',
    label: 'Full access',
    description: 'Runs everything without asking.',
    icon: ShieldOffIcon,
  },
]

const STORAGE_KEY = 'permission-mode'

function load(): PermissionMode {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (PERMISSION_MODES.some((m) => m.id === saved)) return saved as PermissionMode
  } catch {}
  return 'supervised'
}

export function usePermissionMode() {
  const [mode, setMode] = useState(load)
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, mode)
    } catch {}
  }, [mode])
  return [mode, setMode] as const
}
