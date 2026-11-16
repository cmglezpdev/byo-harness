import { z } from "zod";
import { defineTool } from "../../domain/tool.ts";

export const systemTimeTool = defineTool({
  name: "system_time",
  description: "Get the current system time.",
  inputSchema: z.object({}),
  readOnly: true,
  execute: async () => ({ content: new Date().toISOString(), isError: false }),
});
