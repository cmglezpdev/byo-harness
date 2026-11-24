import { LockIcon, ShieldCheckIcon, ShieldOffIcon, type LucideIcon } from 'lucide-react'
import type { PermissionMode } from './types.ts'

export const PERMISSION_MODES: { id: PermissionMode; label: string; description: string; icon: LucideIcon }[] = [
  { id: 'supervised', label: 'Supervised', description: 'Asks before every tool call.', icon: LockIcon },
  {
    id: 'read-only',
    label: 'Read only',
    description: 'Reads freely; asks before writing files or running commands.',
    icon: ShieldCheckIcon,
  },
  { id: 'full-access', label: 'Full access', description: 'Runs everything without asking.', icon: ShieldOffIcon },
]

export const isPermissionMode = (value: unknown): value is PermissionMode =>
  PERMISSION_MODES.some((mode) => mode.id === value)
