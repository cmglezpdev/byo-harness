import type { Tool } from "../../domain/tool.ts";
import { bashTool } from "./bash.ts";
import { readFileTool } from "./read-file.ts";
import { systemTimeTool } from "./system-time.ts";
import { writeFileTool } from "./write-file.ts";

export const builtinTools: Tool[] = [systemTimeTool, bashTool, readFileTool, writeFileTool];
