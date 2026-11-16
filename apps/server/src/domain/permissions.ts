/**
 * How much the agent may do without asking.
 * - supervised: ask before every tool call
 * - read-only: read tools run freely; writes and commands ask first
 * - full-access: never ask
 *
 * Accepted on every request but not enforced yet: there are no tools.
 */
export const PERMISSION_MODES = ["supervised", "read-only", "full-access"] as const;
export type PermissionMode = (typeof PERMISSION_MODES)[number];
