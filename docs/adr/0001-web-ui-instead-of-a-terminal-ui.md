# 1. Use a web UI instead of a terminal UI

- Status: accepted
- Date: 2026-11-15

## Context

byo-harness is a coding agent. It runs shell commands and reads and writes files on the developer's machine. Tools like that are usually command-line programs, and an earlier version of this project had a terminal UI built with Ink.

When I started this version, I had to pick the interface again. The choice decides whether there is an HTTP boundary, which process runs the agent loop, and how the UI learns that a tool call started, needs approval or finished.

## Decision

The interface is a web app in `apps/web`, built with Vite, React and the AI SDK's `useChat` hook. It talks over HTTP to a separate Hono server in `apps/server`, which streams each turn back as a UI message stream. There is no terminal UI and no desktop app.

## Why

Most applications people build around an agent are web applications, not terminal applications. The web version makes me deal with what those products deal with. There is an HTTP boundary, a stream that a browser reads, and UI state for tool calls that are running, waiting for approval or done. A terminal app in one process skips most of that.

The second reason is that this project exists to learn. Building a tool that everybody uses to write code is a different goal from building one to study. For studying, I want to add a panel when I have a question, put a `console.log` in the client, read requests and responses in the browser's network tab, and attach a debugger to the server. In a terminal, the interface and the logs share one screen, and each of those gets more awkward.

Several parts of the web app exist because the browser made them cheap to build. The [dev panel](../../apps/web/src/components/dev-panel.tsx) shows two live JSON trees. The first is the `messages` array from `useChat`. The second is an [event log](../../apps/web/src/lib/event-log.ts) that wraps the `fetch` of the chat transport. It records each request with its body, the HTTP status with elapsed milliseconds, and every `data:` frame of the server-sent event stream, parsed and labeled with its `type`. Both trees can be searched and copied as JSON.

The [usage footer](../../apps/web/src/components/usage-footer.tsx) on each assistant message breaks the turn down by uncached input, cache reads, cache writes, output and reasoning tokens. It gives the cost in USD, marked as reported by the AI Gateway or estimated, and lists every model call with its finish reason. The [context ring](../../apps/web/src/components/context-ring.tsx) shows how much of the context window the last model call used.

The server is a plain Node process with no UI of its own, so debugging it is ordinary Node debugging. The [VS Code launch config](../../.vscode/launch.json) either runs `pnpm dev` under the debugger or attaches to port 9229, which the server's `dev:debug` script opens.

## Alternatives I considered

A terminal UI is the expected choice for a coding agent, and this project had one before. It runs in one process and needs no server. It lost because every inspection tool above would have to be drawn as text in the same terminal as the chat, and because it skips the HTTP and streaming problems I want to work on.

A desktop app would render the same HTML and JavaScript as the web app, so it would keep the inspection tools. It adds a native shell and packaging, and none of that work is about agents.

## Consequences

Something that could be one process is now two, with an HTTP hop between them. The boundary needs request schemas, and the stream can break when a page reloads in the middle of a turn. [ADR 0008](0008-resumable-streams-separate-the-run-from-the-connection.md) covers how a run survives a lost connection.

The agent runs where the server runs, not in the user's shell session. `bash` goes through Node's `exec`, so it uses `/bin/sh` in the server's working directory with the server's environment. Under `pnpm dev` that directory is `apps/server`, and relative paths in `read_file` and `write_file` resolve against it. [ADR 0002](0002-run-locally-as-a-coding-agent.md) covers what that access means.

The two apps connect only in development, through the Vite proxy that forwards `/api` to `127.0.0.1:3001`. The server sends no CORS headers and does not serve the built web app.
