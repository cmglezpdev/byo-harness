import { readFile } from "node:fs/promises";
import { z } from "zod";
import { defineTool } from "../../domain/tool.ts";

export const readFileTool = defineTool({
  name: "read_file",
  description: "Read the contents of a file at the given path.",
  inputSchema: z.object({
    path: z.string().describe("Filesystem path to read."),
  }),
  readOnly: true,
  execute: async ({ path }) => ({ content: await readFile(path, "utf8"), isError: false }),
});
