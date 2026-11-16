import type { ToolSet } from "ai";
import type { Tool } from "../../domain/tool.ts";
import { bashTool } from "./bash.ts";
import { readFileTool } from "./read-file.ts";
import { writeFileTool } from "./write-file.ts";
import { systemTimeTool } from "./system-time.ts";

export const builtinTools: Tool[] = [systemTimeTool, bashTool, readFileTool, writeFileTool];

export const builtinToolsMap: ToolSet = Object.fromEntries(builtinTools.map(tool => [tool.name, tool]))
