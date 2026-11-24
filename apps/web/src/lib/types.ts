import type { FinishReason, UIMessage } from 'ai'

export type Effort = 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max'

export type PermissionMode = 'supervised' | 'read-only' | 'full-access'

export interface ModelInfo {
  id: string
  label: string
  provider: string
  efforts: Effort[]
  defaultEffort: Effort
  price: { input: number; output: number; cacheRead: number; cacheWrite?: number }
  contextWindow: number
}

export interface ModelChoice {
  model: string
  effort: Effort
}

export type ModelHandoff = { from: string; to: string }

export interface TurnUsage {
  inputTokens: number
  noCacheTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  outputTokens: number
  reasoningTokens: number
  costUsd: number
  costSource: 'gateway' | 'estimated' | 'mixed'
  steps: number
}

export type StepUsage = { finishReason: FinishReason; usage: TurnUsage }

export interface ChatMetadata {
  model?: string
  effort?: Effort
  usage?: TurnUsage
  stepUsage?: StepUsage[]
}

export type ChatData = {
  'chat-title': { chatId: string; title: string }
}

export type ChatMessage = UIMessage<ChatMetadata, ChatData>

export const MAX_CHAT_TITLE_LENGTH = 60

export type ChatSummary = {
  id: string
  title: string | null
  archivedAt: string | null
  createdAt: string
  updatedAt: string
}

export type ChatUpdate = { title?: string; archived?: boolean }

export type DiffHunk = { oldStart: number; oldLines: number; newStart: number; newLines: number; lines: string[] }

export type FileWritePreview =
  | { kind: 'diff'; isNew: boolean; binary: boolean; originalHash: string | null; hunks: DiffHunk[] }
  | { kind: 'unavailable'; message: string }
