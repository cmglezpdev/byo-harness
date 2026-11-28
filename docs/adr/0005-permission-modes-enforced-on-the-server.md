# 5. Three permission modes, enforced on the server

- Status: accepted
- Date: 2026-11-15

## Context

`bash` runs any command and `write_file` overwrites any file ([ADR 0002](0002-run-locally-as-a-coding-agent.md)). The user needs a say before calls like these run. The model only asks for a call. The server runs it through the AI SDK, so something between the ask and the run has to decide.

## Decision

There are three permission modes. `full-access` runs every tool call. `read-only` runs the tools marked read-only and asks before the rest. `supervised` asks before every call. Each tool declares one boolean, `readOnly`, and [`requiresApproval`](../../apps/server/src/domain/permissions.ts) maps the mode and the flag to ask or run.

The browser picks the mode and sends it with every request. The server decides. `prepareCall` in [`agent.ts`](../../apps/server/src/infrastructure/ai/agent.ts) turns the mode into the SDK's `toolApproval` map for that request. [Tools and permissions](../tools-and-permissions.md#three-permission-modes) describes how that map works and how an approval travels between browser and server.

## Why

The model cannot run anything. The server runs the tools, so the check belongs where the tool runs. The server is the process that would call `execute`, and a call the mode holds back does not reach it until a person answers. The browser shows the question and returns the answer. It cannot run a call on its own.

Three levels cover the choices I want. Everything runs, only reads run on their own, or nothing runs without asking. One flag per tool is enough to express them.

The mode is chosen per request, so it travels with each request as a call option, next to the model and the effort. The permission picker's current value goes with every message and every approval answer. A chat can start in `supervised` and switch to `full-access` halfway through, and the server keeps no mode of its own to update.

## Alternatives I considered

Deciding in the browser, with the server asking on every call and the browser answering the safe ones itself. The rule would live in the client, away from where the tool runs. Every automatic answer would also cost a second request, because an approval request ends the run.

A per-tool or per-command allowlist, the way larger coding agents allow `git status` but not `git push`. It needs a matcher per tool, and for `bash` a reading of the shell command. The rule would stop fitting in one function.

A static `needsApproval` on each tool. The SDK supports it, but a value fixed on the tool cannot follow a mode chosen per request.

## Consequences

`bash` is not read-only, so in `read-only` mode every command asks, `ls` included. And `read-only` means "changes nothing", not "safe to read". `read_file` reads `.env` without a prompt.

`full-access` has no guard at all, on a real filesystem with no sandbox ([ADR 0002](0002-run-locally-as-a-coding-agent.md)). The server enforces the mode, but the client chooses it, so any client that reaches the port can send `full-access`.

`readOnly` is the tool author's claim. Nothing checks that a read-only tool writes nothing.

There is no "allow for this session". Each call asks on its own, and after a denial the model can call the same tool again and ask again.
