import { BracesIcon, PanelLeftIcon, SquarePenIcon } from 'lucide-react'
import { ThemeToggle } from '@/components/theme-toggle'
import { Button } from '@/components/ui/button'

export function AppHeader({ sidebarOpen, devOpen, onShowSidebar, onNewChat, onToggleDev }: {
  sidebarOpen: boolean
  devOpen: boolean
  onShowSidebar: () => void
  onNewChat: () => void
  onToggleDev: () => void
}) {
  return (
    <header className="flex items-center justify-between">
      <div className="flex items-center gap-1">
        {!sidebarOpen && (
          <Button variant="ghost" size="icon-sm" onClick={onShowSidebar} aria-label="Show chat list">
            <PanelLeftIcon />
          </Button>
        )}
        <span className="text-sm font-medium">eta-harness</span>
      </div>
      <div className="flex items-center gap-1">
        {!sidebarOpen && (
          <Button variant="ghost" size="icon-sm" onClick={onNewChat} aria-label="New chat">
            <SquarePenIcon />
          </Button>
        )}
        <Button
          variant={devOpen ? 'secondary' : 'ghost'}
          size="icon-sm"
          onClick={onToggleDev}
          aria-label="Toggle dev panel"
          aria-pressed={devOpen}
        >
          <BracesIcon />
        </Button>
        <ThemeToggle />
      </div>
    </header>
  )
}
