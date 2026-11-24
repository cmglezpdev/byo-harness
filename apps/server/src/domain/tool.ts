import type { z } from "zod";

export type ToolResult = {
  content: string;
  isError: boolean;
};

export interface Tool<Schema extends z.ZodType = z.ZodType> {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Schema;
  readonly readOnly: boolean;
  review?(input: z.infer<Schema>): Promise<unknown>;
  execute(input: z.infer<Schema>, approvedReview?: unknown): Promise<ToolResult>;
}

export function defineTool<Schema extends z.ZodType>(tool: Tool<Schema>): Tool<Schema> {
  return tool;
}
