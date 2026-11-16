import type { Price } from "./models.ts";
import { z } from "zod";

/** Normalized AI SDK tokens and cost for one assistant turn, across all steps. */
export interface TurnUsage {
  inputTokens: number;
  /** Input tokens billed at full price. */
  noCacheTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  /** Gateway cost when available; otherwise a base-tier estimate. */
  costUsd: number;
  costSource: "gateway" | "estimated" | "mixed";
  steps: number;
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

// Gateway metadata is provider-owned. Zero is a valid reported cost.
const gatewayMetadataSchema = z.object({
  gateway: z.object({
    cost: z.union([z.number(), z.string().trim().min(1).pipe(z.coerce.number())])
      .pipe(z.number().finite().nonnegative()),
  }),
});

export function summarizeUsage(raw: RawUsage, price: Price, providerMetadata?: unknown): TurnUsage {
  const inputTokens = raw.inputTokens ?? 0;
  const cacheReadTokens = raw.inputTokenDetails.cacheReadTokens ?? 0;
  const cacheWriteTokens = raw.inputTokenDetails.cacheWriteTokens ?? 0;
  // AI SDK inputTokens is the total, unlike Anthropic's native input_tokens.
  // Writes have their own rate, so they must not also be billed as uncached input.
  const noCacheTokens =
    raw.inputTokenDetails.noCacheTokens ?? Math.max(0, inputTokens - cacheReadTokens - cacheWriteTokens);
  const outputTokens = raw.outputTokens ?? 0;
  const perToken = (usdPerMillion: number) => usdPerMillion / 1_000_000;

  const estimatedCostUsd =
    noCacheTokens * perToken(price.input) +
    cacheReadTokens * perToken(price.cacheRead) +
    cacheWriteTokens * perToken(price.cacheWrite ?? price.input) +
    outputTokens * perToken(price.output);
  const reported = gatewayMetadataSchema.safeParse(providerMetadata);

  return {
    inputTokens,
    noCacheTokens,
    cacheReadTokens,
    cacheWriteTokens,
    outputTokens,
    reasoningTokens: raw.outputTokenDetails.reasoningTokens ?? 0,
    costUsd: reported.success ? reported.data.gateway.cost : estimatedCostUsd,
    costSource: reported.success ? "gateway" : "estimated",
    steps: 1,
  };
}

/** Each model call has its own Gateway cost; final metadata only describes the last call. */
export function summarizeTurnUsage(raw: RawUsage, price: Price, steps: TurnUsage[]): TurnUsage {
  const usage = summarizeUsage(raw, price);
  if (steps.length === 0) return { ...usage, steps: 0 };
  const reportedSteps = steps.filter((step) => step.costSource === "gateway").length;

  return {
    ...usage,
    costUsd: steps.reduce((total, step) => total + step.costUsd, 0),
    costSource: reportedSteps === steps.length ? "gateway" : reportedSteps === 0 ? "estimated" : "mixed",
    steps: steps.length,
  };
}
