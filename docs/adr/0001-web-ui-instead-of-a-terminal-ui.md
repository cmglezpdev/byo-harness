# 1. Use a web UI instead of a terminal UI

- Status: accepted
- Date: 2026-11-15

## Context

eta-harness is a coding agent. It will run shell commands and read and write files on the developer's machine. Tools like that are usually command-line programs, and an earlier version of this project had a terminal UI built with Ink.

Starting this version, I have to pick the interface again. The choice decides whether there is an HTTP boundary, which process runs the agent loop, and how the UI learns what the agent is doing while a turn runs.

## Decision

The interface is a web app in `apps/web`, built with Vite, React and the AI SDK's `useChat` hook. It talks over HTTP to a separate Hono server in `apps/server`, which streams each turn back as a UI message stream. There is no terminal UI and no desktop app.

## Why

Most applications people build around an agent are web applications, not terminal applications. Building the web version makes me deal with what those products deal with. There is an HTTP boundary, a stream that a browser reads, and UI state for each part of a turn as it arrives. A terminal app in one process skips most of that.

The second reason is that this project exists to learn. Building a tool that everybody uses to write code is a different goal from building one to study. For studying, the browser gives me more room than a terminal. When I have a question about what the agent did, I can add a panel that renders the answer, put a `console.log` in the client, read each request and response in the network tab, and attach a debugger to the server. The server is a plain Node process with no UI of its own, so debugging it is ordinary Node debugging. In a terminal, the interface and the logs share one screen, and each of those gets more awkward.

## Alternatives I considered

A terminal UI is the expected choice for a coding agent, and this project had one before. It runs in one process and needs no server. It lost because every panel and log I add would have to be drawn as text in the same terminal as the chat, and because it skips the HTTP and streaming problems I want to work on.

A desktop app would render the same HTML and JavaScript as the web app, so it would keep the browser's inspection tools. It adds a native shell and packaging, and none of that work is about agents.

## Consequences

Something that could be one process is two, with an HTTP hop between them. The request and response formats become a contract between two apps. A turn lives on one HTTP response, and the route passes the request's abort signal to the agent. Closing or reloading the page in the middle of a turn stops the turn, and the reloaded page starts a new chat.

The agent runs where the server runs, not in the user's shell session. Whatever it does on the machine, it does as the server process, with that process's working directory and environment.

The two apps connect only in development, through the Vite proxy that forwards `/api` to `127.0.0.1:3001`. The server sends no CORS headers and does not serve the built web app.
