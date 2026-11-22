export const EFFORTS = ["none", "minimal", "low", "medium", "high", "xhigh", "max"] as const;
export type Effort = (typeof EFFORTS)[number];

/** USD per 1M tokens, base tier. Source: https://ai-gateway.vercel.sh/v1/models (2026-11-15). */
export interface Price {
  input: number;
  output: number;
  cacheRead: number;
  /** Omitted when the provider caches implicitly and doesn't bill writes separately. */
  cacheWrite?: number;
}

export interface ModelInfo {
  id: string;
  label: string;
  provider: string;
  efforts: Effort[];
  defaultEffort: Effort;
  price: Price;
  contextWindow: number;
}

// Cheap models from different families, picked for comparing reasoning, caching and token usage.
export const MODELS: ModelInfo[] = [
  {
    id: "openai/gpt-6-luna",
    label: "GPT-6 Luna",
    provider: "OpenAI",
    efforts: ["none", "low", "medium", "high", "xhigh", "max"],
    defaultEffort: "low",
    price: { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
    // Gateway context: 1,050,000. Base price up to 272,000 input tokens; above that
    // input 0.2, output 0.75, cacheRead 0.02, cacheWrite 0.25.
    contextWindow: 272_000,
  },
  {
    id: "openai/gpt-6.1-terra",
    label: "GPT-6.1 Terra",
    provider: "OpenAI",
    efforts: ["none", "low", "medium", "high", "xhigh", "max"],
    defaultEffort: "low",
    price: { input: 1, output: 5, cacheRead: 0.05, cacheWrite: 1.25 },
    // Gateway context: 1,050,000. Base price up to 272,000 input tokens; above that
    // input 2, output 7.5, cacheRead 0.1, cacheWrite 2.5.
    contextWindow: 272_000,
  },
  {
    id: "anthropic/claude-haiku-5.5",
    label: "Claude Haiku 5.5",
    provider: "Anthropic",
    efforts: ["none", "low", "medium", "high", "xhigh", "max"],
    defaultEffort: "low",
    price: { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
    // Gateway context: 1,000,000. Base price up to 100,000 input tokens; above that
    // input 0.5, output 2.5, cacheRead 0.05, cacheWrite 0.625.
    contextWindow: 100_000,
  },
  {
    id: "anthropic/claude-sonnet-5.5",
    label: "Claude Sonnet 5.5",
    provider: "Anthropic",
    efforts: ["low", "medium", "high", "xhigh", "max"],
    defaultEffort: "low",
    price: { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
    contextWindow: 1_000_000,
  },
  {
    id: "alibaba/qwen3.8-flash",
    label: "Qwen 3.8 Flash",
    provider: "Alibaba",
    efforts: ["low", "medium", "xhigh"],
    defaultEffort: "low",
    price: { input: 0.15, output: 0.47, cacheRead: 0.016, cacheWrite: 0.2 },
    contextWindow: 991_000,
  },
  {
    id: "zai/glm-5.3-flash",
    label: "GLM 5.3 Flash",
    provider: "Z.ai",
    efforts: ["low", "high", "max"],
    defaultEffort: "low",
    price: { input: 0.15, output: 0.5, cacheRead: 0.03 },
    contextWindow: 1_000_000,
  },
  {
    id: "deepseek/deepseek-v4.1-flash",
    label: "DeepSeek V4.1 Flash",
    provider: "DeepSeek",
    efforts: ["none", "low", "high", "max"],
    defaultEffort: "low",
    price: { input: 0.3, output: 1.2, cacheRead: 0.006 },
    contextWindow: 1_048_576,
  },
  {
    id: "moonshotai/kimi-k2.7-code",
    label: "Kimi K2.7 Code",
    provider: "Moonshot",
    efforts: ["none", "low", "medium", "high"],
    defaultEffort: "low",
    price: { input: 0.95, output: 4, cacheRead: 0.19 },
    contextWindow: 256_000,
  },
  {
    id: "minimax/minimax-m3.1-flash",
    label: "MiniMax M3.1 Flash",
    provider: "MiniMax",
    efforts: ["low", "medium", "high", "xhigh", "max"],
    defaultEffort: "low",
    price: { input: 0.15, output: 0.6, cacheRead: 0.015 },
    contextWindow: 1_000_000,
  },
];

export const DEFAULT_MODEL = MODELS[0]!;

export const TITLE_MODEL = findModel("openai/gpt-6-luna")!;

export function findModel(id: string): ModelInfo | undefined {
  return MODELS.find((m) => m.id === id);
}
