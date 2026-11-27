# 5. Three permission modes, enforced on the server

- Status: accepted
- Date: 2026-11-15

## Context

`bash` runs any command and `write_file` overwrites any file ([ADR 0002](0002-run-locally-as-a-coding-agent.md)). The user needs a say before calls like these run. The model only asks for a call, and the server runs it through the AI SDK, so something between the ask and the run has to decide.

## Decision

There are three permission modes. `supervised` asks before every tool call, `read-only` asks before any tool not marked read-only, and `full-access` never asks. Each tool declares one boolean, `readOnly`, and [`requiresApproval`](../../apps/server/src/domain/permissions.ts) maps mode and flag to ask or run.

The browser chooses the mode and shows the approval card. The server decides. The mode travels in every turn request, and `prepareCall` in [`agent.ts`](../../apps/server/src/infrastructure/ai/agent.ts) turns it into the SDK's `toolApproval` map for that request.

## Why

The model cannot run anything, so the check belongs where the tool runs. The server is the process that would call `execute`. With the rule there, no client and no model output gets a call past it without a person saying yes. The browser only renders the question and returns the answer.

One boolean per tool keeps the rule small enough to read in one function. `requiresApproval` is a three-case switch, and it shows which tools run in which mode without opening the tools.

The mode travels with each request so the user can change it mid-chat. `permissionMode` is in `callOptionsSchema` and in `turnRequestSchema` ([`schemas.ts`](../../apps/server/src/presentation/schemas.ts)), and the permission picker's current value goes with every message and every approval answer. A chat can start in `supervised` and move to `full-access` later with no server state to update.

A tool that may run gets `undefined`, not `"approved"`. The commit that added the modes records why: `"approved"` also runs the tool but adds an automatic approval part to every call.

## Alternatives I considered

Deciding in the browser, with the server asking on every call and the browser answering the safe ones itself. The rule would live in the client, away from where the tool runs. Every automatic answer would also cost a second request, because an approval request always ends the run.

A per-tool or per-command allowlist, the way real coding agents allow `git status` but not `git push`. It needs a matcher per tool, and for `bash` a reading of the shell command. The rule would stop fitting in one function.

A static `needsApproval` on each tool. The SDK supports it, but a value fixed on the tool cannot follow a mode chosen per request.

## Consequences

`bash` is not read-only, so in `read-only` mode every command asks, `ls` included. And `read-only` means "changes nothing", not "safe to read". `read_file` reads `.env` without a prompt.

`full-access` has no guard at all, on a real filesystem with no sandbox ([ADR 0002](0002-run-locally-as-a-coding-agent.md)). The server enforces the mode, but the client chooses it, so any client that reaches the port can send `full-access`.

`readOnly` is the tool author's claim. Nothing checks that a read-only tool writes nothing.

There is no "allow for this session". Each call asks on its own, and after a denial the model can call the same tool again and ask again.

Changing the mode does not reopen a pending question. The SDK evaluates the rule again when the answer arrives, but only an automatic denial could override the user, and no mode produces one. The pending call must still be answered, because the server refuses a new message while an approval is pending.
