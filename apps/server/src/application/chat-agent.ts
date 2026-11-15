import { ToolLoopAgent } from "ai";

// The model id is a Vercel AI Gateway id ("provider/model"); the gateway reads AI_GATEWAY_API_KEY.
export function createChatAgent(model: string) {
  return new ToolLoopAgent({
    model,
    instructions: "You are a helpful assistant. Answer concisely.",
  });
}

export type ChatAgent = ReturnType<typeof createChatAgent>;
