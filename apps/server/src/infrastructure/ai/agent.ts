import { ToolLoopAgent, type LanguageModel, type ModelMessage, type ToolApprovalConfiguration, type ToolSet } from "ai";
import { z } from "zod";
import type { AgentOptions } from "../../application/chat-turns.ts";
import { DEFAULT_MODEL, EFFORTS } from "../../domain/models.ts";
import { PERMISSION_MODES, requiresApproval, type PermissionMode } from "../../domain/permissions.ts";
import type { Tool } from "../../domain/tool.ts";
import { builtinTools } from "../tools/index.ts";

const agentOptionsSchema: z.ZodType<AgentOptions> = z.object({
  model: z.string(),
  effort: z.enum(EFFORTS),
  permissionMode: z.enum(PERMISSION_MODES),
});

type ApprovalContext = { messages: ModelMessage[]; toolCallId: string };

function approvalRequest({ messages, toolCallId }: ApprovalContext) {
  if (messages.at(-1)?.role !== "tool") return;
  const assistant = messages.findLast((message) => message.role === "assistant");
  if (!assistant || typeof assistant.content === "string") return;
  for (const part of assistant.content) {
    if (part.type === "tool-approval-request" && part.toolCallId === toolCallId) return part;
  }
}

function approvedReview(context: ApprovalContext): unknown {
  const reason = approvalRequest(context)?.reason;
  return reason === undefined ? undefined : JSON.parse(reason);
}

function toToolSet(tools: Tool[]): ToolSet {
  return Object.fromEntries(tools.map((tool) => [tool.name, {
    description: tool.description,
    inputSchema: tool.inputSchema,
    execute: (input: unknown, context: ApprovalContext) => tool.execute(input, approvedReview(context)),
  }]));
}

function toolApproval(tools: Tool[], mode: PermissionMode): ToolApprovalConfiguration<ToolSet, unknown> {
  return Object.fromEntries(tools.map((tool) => {
    if (!requiresApproval(mode, tool)) return [tool.name, undefined];
    const { review } = tool;
    if (!review) return [tool.name, "user-approval"];
    return [tool.name, async (input: unknown, context: ApprovalContext) => approvalRequest(context)
      ? "user-approval"
      : { type: "user-approval", reason: JSON.stringify(await review(input)) }];
  }));
}

export function createChatAgent({ tools = builtinTools, languageModel = (id: string): LanguageModel => id } = {}) {
  return new ToolLoopAgent({
    model: languageModel(DEFAULT_MODEL.id),
    instructions: "You are a helpful assistant. Answer concisely.",
    providerOptions: { gateway: { caching: "auto" } },
    callOptionsSchema: agentOptionsSchema,
    tools: toToolSet(tools),
    prepareCall: ({ options, ...settings }) => ({
      ...settings,
      model: languageModel(options.model),
      reasoning: options.effort,
      toolApproval: toolApproval(tools, options.permissionMode),
    }),
  });
}
