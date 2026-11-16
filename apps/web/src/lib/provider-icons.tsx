import { BotIcon } from 'lucide-react'
import anthropic from '@lobehub/icons-static-svg/icons/claude-color.svg?raw'
import deepseek from '@lobehub/icons-static-svg/icons/deepseek-color.svg?raw'
import minimax from '@lobehub/icons-static-svg/icons/minimax-color.svg?raw'
import moonshot from '@lobehub/icons-static-svg/icons/kimi-color.svg?raw'
import openai from '@lobehub/icons-static-svg/icons/openai.svg?raw'
import alibaba from '@lobehub/icons-static-svg/icons/qwen-color.svg?raw'
import zai from '@lobehub/icons-static-svg/icons/zhipu-color.svg?raw'
import { cn } from '@/lib/utils'

// Keyed by ModelInfo.provider. Inline SVG so the mono OpenAI logo follows currentColor.
const ICONS: Record<string, string> = {
  OpenAI: openai,
  Anthropic: anthropic,
  Alibaba: alibaba,
  'Z.ai': zai,
  DeepSeek: deepseek,
  Moonshot: moonshot,
  MiniMax: minimax,
}

export function ProviderIcon({ provider, className }: { provider: string; className?: string }) {
  const svg = ICONS[provider]
  if (!svg) return <BotIcon className={cn('size-4', className)} />
  return (
    <span
      aria-hidden
      className={cn('inline-flex size-4 shrink-0 [&>svg]:size-full', className)}
      // Static SVGs bundled from an npm package, not user input.
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}
