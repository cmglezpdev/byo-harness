# 2. Run locally as a coding agent with direct access to the machine

- Status: accepted
- Date: 2026-11-15

## Context

An agent is only interesting with tools. Without them it is a chat with a model. The project needs tools now, and the tools need something real to act on.

Agents inside a company usually get internal tools. They reach into the organization, its tasks and its internal systems, and they carry that company's business logic.

## Decision

The server runs on the developer's machine. It listens on `127.0.0.1`, port 3001 unless `PORT` says otherwise ([`index.ts`](../../apps/server/src/index.ts), [`config.ts`](../../apps/server/src/infrastructure/config.ts)). It is a coding agent with four tools in [`infrastructure/tools/`](../../apps/server/src/infrastructure/tools/):

- `bash` runs a command with Node's `exec` and returns stdout and stderr together, with a 120 second timeout and a 10 MB output limit.
- `read_file` reads a file at any path as UTF-8.
- `write_file` creates or overwrites a file at any path and creates missing parent directories.
- `system_time` returns the current time as an ISO string.

## Why

If I built this to be deployed, I would need a domain for it. I would have to invent a fake business and then fake tools for that business. That work teaches nothing about agents.

Running locally, the agent gets a real environment for free. It has a filesystem, projects, code and a shell. The operating system already does the work, so the tools stay small. The four tools are 65 lines together, imports included. Adding a tool means one `defineTool` call in a new file and one entry in `index.ts`. I can also run experiments on real use and on the quality of the answers, with tasks I actually have instead of tasks I made up.

So I chose to spend the time on the agent, not on inventing a domain for it.

## Alternatives I considered

A deployed service with a domain-specific toolset is the shape most company agents have. It lost because I have no real business to put behind it. Every tool would be invented, and the time would go into a fake domain instead of into the agent.

## Consequences

The agent has the server's full access to the machine. There is no sandbox. The tools have no path restriction, no command allowlist and no working-directory limit. `read_file` and `write_file` accept any path the server's user can open. `bash` inherits the server's environment, and the dev script loads `.env` into that environment, so one `env` call through `bash` prints `AI_GATEWAY_API_KEY`.

Nothing stands between a tool call and its execution. When the model calls a tool, the agent runs it in the same step. Guarding tool calls is a decision I still have to make.

The server has no authentication and no user model. Any client that reaches the port can start a turn, and that turn has the same access as the server. So the server must stay on `127.0.0.1`. The loopback binding keeps other machines out. It does not keep out other programs on the same machine.

Deployment is out of scope by choice. Nothing in the repo builds, hosts or isolates the server for other users. A service would need authentication, a user model and sandboxed tools, and none of them exist.
