import type { z } from "zod";

export type ToolResult = {
  content: string;
  isError: boolean;
};

// A tool the model can call. The zod schema does two jobs: it becomes the JSON schema
// sent to the model, and it validates the arguments the model sends back.
export interface Tool<Schema extends z.ZodType = z.ZodType> {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Schema;
  /** Read-only tools never change anything, so "read-only" mode runs them without asking. */
  readonly readOnly: boolean;
  execute(input: z.infer<Schema>): Promise<ToolResult>;
}

/** Identity helper so `execute` gets its input type inferred from the schema. */
export function defineTool<Schema extends z.ZodType>(tool: Tool<Schema>): Tool<Schema> {
  return tool;
}
