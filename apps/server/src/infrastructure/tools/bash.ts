import { exec } from "node:child_process";
import { z } from "zod";
import { defineTool } from "../../domain/tool.ts";

export const bashTool = defineTool({
  name: "bash",
  description: "Run a shell command and return its combined stdout/stderr.",
  inputSchema: z.object({
    command: z.string().describe("The command to run."),
  }),
  readOnly: false,
  execute: ({ command }) =>
    new Promise((resolve) => {
      exec(command, { maxBuffer: 10 * 1024 * 1024, timeout: 120_000 }, (err, stdout, stderr) => {
        const output = stdout + stderr;
        resolve(
          err
            ? { content: `${output}\n[exit code: ${err.code ?? err.signal}]`, isError: true }
            : { content: output, isError: false },
        );
      });
    }),
});
