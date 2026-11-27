# 2. Run locally as a coding agent with direct access to the machine

- Status: accepted
- Date: 2026-11-15

## Context

An agent is only interesting with tools. Without them it is a chat with a model. The project needed tools, and the tools needed something real to act on.

Agents inside a company usually get internal tools. They reach into the organization, its tasks and its internal systems, and they carry that company's business logic.

## Decision

The server runs on the developer's machine. It listens on `127.0.0.1`, port 3001 unless `PORT` says otherwise ([`index.ts`](../../apps/server/src/index.ts), [`config.ts`](../../apps/server/src/infrastructure/config.ts)). It is a coding agent with four tools in [`infrastructure/tools/`](../../apps/server/src/infrastructure/tools/):

- `bash` runs a command with Node's `exec` and returns stdout and stderr together, with a 120 second timeout and a 10 MB output limit.
- `read_file` reads a file at any path as UTF-8.
- `write_file` creates or overwrites a file at any path and creates missing parent directories. It shows a diff for approval and refuses to write if the file changed after that diff ([ADR 0009](0009-file-writes-approved-by-reviewed-diff.md)).
- `system_time` returns the current time as an ISO string.

## Why

If I built this to be deployed, I would need a domain for it. I would have to invent a fake business and then fake tools for that business. That work teaches nothing about agents.

Running locally, the agent gets a real environment for free. It has a filesystem, projects, code and a shell. The operating system already does the work, so the tools stay small. `bash`, `read_file` and `system_time` are 46 lines together, imports included. `write_file` is 62 lines, and most of them are the diff review. Adding a tool means one `defineTool` call in a new file and one entry in `index.ts`. I can also run experiments on real use and on the quality of the answers, with tasks I actually have instead of tasks I made up.

So I chose to spend the time on the agent, not on inventing a domain for it.

## Alternatives I considered

A deployed service with a domain-specific toolset is the shape most production agents have. It lost because I have no real business to put behind it. Every tool would be invented, and the time would go into a fake domain instead of into the loop, streaming, approvals and history.

## Consequences

This server is not safe to expose to a network. It has no authentication and no user model. Any client that reaches the port can start a turn, and each turn request carries its own `permissionMode`, so the client can ask for `full-access`. Binding to `127.0.0.1` keeps other machines out. Other web pages in the user's browser are stopped by the browser. The turn route reads only `application/json` bodies, which need a CORS preflight from another origin, and the server sends no CORS headers.

There is no sandbox. The tools have no path restriction, no command allowlist and no working-directory limit. `read_file` and `write_file` accept any path the server's user can open. `bash` inherits the server's environment, and the dev script loads `.env` into that environment, so one `env` call through `bash` prints `AI_GATEWAY_API_KEY`.

The permission modes are the only guard between the model and the machine. The server enforces them ([ADR 0005](0005-permission-modes-enforced-on-the-server.md), [tools and permissions](../tools-and-permissions.md)). `supervised` asks before every tool call, and `full-access` asks for nothing. `read-only` asks before `bash` and `write_file`. It does not block them. It also lets `read_file` open any file without a prompt, `.env` included. Outside `full-access`, the guard is a person reading each proposed call.

Deployment is out of scope by choice. Nothing in the repo builds, hosts or isolates the server for other users. A service would need authentication, a user model and sandboxed tools, and none of them exist.
