import { ToolLoopAgent, type ToolApprovalStatus } from "ai";
import { z } from "zod";
import { DEFAULT_MODEL, EFFORTS } from "../domain/models.ts";
import { PERMISSION_MODES, requiresApproval, type PermissionMode } from "../domain/permissions.ts";
import { builtinTools, builtinToolsMap } from "../infrastructure/tools/index.ts";

// Model, effort and permission mode are chosen per request, so they travel as call options.
const callOptionsSchema = z.object({
  model: z.string(),
  effort: z.enum(EFFORTS),
  permissionMode: z.enum(PERMISSION_MODES),
});

// "user-approval" pauses the stream until the client answers; undefined runs the tool directly.
// ("approved" would also run it, but adds an automatic approval part to every call.)
function toolApprovalFor(mode: PermissionMode): Record<string, ToolApprovalStatus> {
  return Object.fromEntries(
    builtinTools.map((tool) => [tool.name, requiresApproval(mode, tool) ? "user-approval" : undefined]),
  );
}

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
      toolApproval: toolApprovalFor(options.permissionMode),
    }),
  });
}

export type ChatAgent = ReturnType<typeof createChatAgent>;
