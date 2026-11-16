import type { Price } from "./models.ts";

/** Token counts for one assistant turn (all steps), plus an estimated cost. */
export interface TurnUsage {
  inputTokens: number;
  /** Input tokens billed at full price. */
  noCacheTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  /** Estimated from base-tier prices; long-context tiers aren't applied. */
  costUsd: number;
}

export interface RawUsage {
  inputTokens: number | undefined;
  inputTokenDetails: {
    noCacheTokens: number | undefined;
    cacheReadTokens: number | undefined;
    cacheWriteTokens: number | undefined;
  };
  outputTokens: number | undefined;
  outputTokenDetails: { reasoningTokens: number | undefined };
}

export function summarizeUsage(raw: RawUsage, price: Price): TurnUsage {
  const inputTokens = raw.inputTokens ?? 0;
  const cacheReadTokens = raw.inputTokenDetails.cacheReadTokens ?? 0;
  const cacheWriteTokens = raw.inputTokenDetails.cacheWriteTokens ?? 0;
  const noCacheTokens =
    raw.inputTokenDetails.noCacheTokens ?? Math.max(0, inputTokens - cacheReadTokens - cacheWriteTokens);
  const outputTokens = raw.outputTokens ?? 0;
  const perToken = (usdPerMillion: number) => usdPerMillion / 1_000_000;

  const costUsd =
    noCacheTokens * perToken(price.input) +
    cacheReadTokens * perToken(price.cacheRead) +
    cacheWriteTokens * perToken(price.cacheWrite ?? price.input) +
    outputTokens * perToken(price.output);

  return {
    inputTokens,
    noCacheTokens,
    cacheReadTokens,
    cacheWriteTokens,
    outputTokens,
    reasoningTokens: raw.outputTokenDetails.reasoningTokens ?? 0,
    costUsd,
  };
}
