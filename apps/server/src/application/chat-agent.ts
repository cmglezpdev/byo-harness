import { ToolLoopAgent } from "ai";
import { z } from "zod";
import { DEFAULT_MODEL, EFFORTS } from "../domain/models.ts";
import { builtinToolsMap } from "../infrastructure/tools/index.ts";

// Model and effort are chosen per request, so they travel as call options.
const callOptionsSchema = z.object({
  model: z.string(),
  effort: z.enum(EFFORTS),
});

// Model ids are Vercel AI Gateway ids ("provider/model"); the gateway reads AI_GATEWAY_API_KEY.
export function createChatAgent() {
  return new ToolLoopAgent({
    model: DEFAULT_MODEL.id,
    instructions: "You are a helpful assistant. Answer concisely.",
    providerOptions: { gateway: { caching: "auto" } },
    callOptionsSchema,
    tools: builtinToolsMap,
    prepareCall: ({ options, ...settings }) => ({
      ...settings,
      model: options.model,
      reasoning: options.effort,
    }),
  });
}

export type ChatAgent = ReturnType<typeof createChatAgent>;
