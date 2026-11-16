import type { Tool } from "./tool.ts";

/**
 * How much the agent may do without asking.
 * - supervised: ask before every tool call
 * - read-only: read tools run freely; writes and commands ask first
 * - full-access: never ask
 */
export const PERMISSION_MODES = ["supervised", "read-only", "full-access"] as const;
export type PermissionMode = (typeof PERMISSION_MODES)[number];

/** Whether a call to `tool` must wait for the user's approval under `mode`. */
export function requiresApproval(mode: PermissionMode, tool: Pick<Tool, "readOnly">): boolean {
  switch (mode) {
    case "supervised":
      return true;
    case "read-only":
      return !tool.readOnly;
    case "full-access":
      return false;
    default: {
      const exhaustive: never = mode;
      return exhaustive;
    }
  }
}
