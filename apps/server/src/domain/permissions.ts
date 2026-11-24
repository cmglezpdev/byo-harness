import type { Tool } from "./tool.ts";

export const PERMISSION_MODES = ["supervised", "read-only", "full-access"] as const;
export type PermissionMode = (typeof PERMISSION_MODES)[number];

export function requiresApproval(mode: PermissionMode, tool: Pick<Tool, "readOnly">): boolean {
  switch (mode) {
    case "supervised":
      return true;
    case "read-only":
      return !tool.readOnly;
    case "full-access":
      return false;
  }
}
