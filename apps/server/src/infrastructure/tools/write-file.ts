import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { z } from "zod";
import { defineTool } from "../../domain/tool.ts";

export const writeFileTool = defineTool({
  name: "write_file",
  description: "Write content to a file (creating or overwriting it).",
  inputSchema: z.object({
    path: z.string().describe("Filesystem path to write."),
    content: z.string().describe("The content to write."),
  }),
  readOnly: false,
  execute: async ({ path, content }) => {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
    return { content: `wrote ${path}`, isError: false };
  },
});
