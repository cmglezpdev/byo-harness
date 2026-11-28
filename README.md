# byo-harness

byo-harness is a local coding agent with a web UI. The server runs a Vercel AI SDK `ToolLoopAgent` with shell and filesystem tools, and the browser streams each step and asks before the agent acts.

It is a learning project in a narrow sense. I take each part of an agent harness on its own, build it, and write down why it is built that way and what I rejected. The project is in active development, and every decision so far has a record in [`docs/adr`](docs/adr/README.md).

## What works today

- Streaming chat with an agent on AI SDK v7. Reasoning and tool steps render inline and collapse when the response ends.
- Model and reasoning effort chosen per message from the catalog in [`domain/models.ts`](apps/server/src/domain/models.ts). Every model goes through the Vercel AI Gateway. A divider marks the point where a chat switches to another model.
- Four tools: `bash`, `read_file`, `write_file` and `system_time`.
- Three permission modes, checked on the server. Supervised asks before every tool call. Read only runs read tools and asks before writes and shell commands. Full access asks for nothing.
- Approve or deny tool calls from the chat. A `write_file` request shows the diff it will apply, and the server refuses the write if the file changed after that diff was prepared.
- Chats stored in SQLite through Drizzle, with migrations applied at startup. The chat id lives in the URL, so a reload reopens the same chat.
- A chat list with rename, archive, delete and title regeneration. A separate model call with reasoning off names each new chat after its first message, and the title reaches the browser inside the response stream.
- Resumable runs. A response keeps generating on the server when the tab reloads or closes, and the browser reconnects and replays it. Stop aborts the run on the server.
- Token usage and cost for each response, broken down by step and by cache reads and writes. The cost is the one the AI Gateway reports, or an estimate from catalog prices when it reports none. A ring in the composer shows how much of the context window the chat fills.
- A dev panel with the live `UIMessage` JSON and a timed log of every request body and stream frame.

## How it is put together

The repo is a pnpm workspace with two apps.

- `apps/web` is Vite, React, shadcn AI Elements and `useChat` from `@ai-sdk/react`. It runs on `localhost:5173` and proxies `/api` to the server.
- `apps/server` is Hono on `127.0.0.1:3001`, split into four layers.
  - `domain` has the rules that need no I/O, such as the model catalog, the permission modes, how a chat action changes the history and the usage math.
  - `application` runs a chat turn, keeps the in-memory runs and names chats.
  - `infrastructure` builds the agent and the tools, and holds the SQLite repository and the title model call.
  - `presentation` has the Hono routes and the request schemas.

A turn takes this path:

1. The browser sends one action to `POST /api/chat`, either a new user message or the answers to pending approvals, along with the model, effort and permission mode.
2. The server loads the history from SQLite, applies the action and saves the changed message.
3. The server starts a run and streams the agent's output as a UI message stream. The run records every chunk it sends.
4. When the agent finishes, the server saves the response. For a new chat it also generates a title while the agent runs and writes it into the same stream.
5. A browser that reconnects calls `GET /api/chat/:chatId/stream` and receives the recorded chunks, then the live ones.

## Documentation

The explanations describe how each part works. The decision records say why it works that way.

### How it works

- [How the agent loop works](docs/how-the-agent-loop-works.md)
- [Tools and permissions](docs/tools-and-permissions.md)
- [Streaming](docs/streaming.md)
- [Resumable chat streams](docs/resumable-chat-streams.html). This one is an interactive HTML page. GitHub shows its source, so open it in a browser from a local clone.

### Decisions

Each record states one decision, the alternatives and the reason. The [ADR index](docs/adr/README.md) explains the format.

| ADR | Decision |
| --- | --- |
| [0001](docs/adr/0001-web-ui-instead-of-a-terminal-ui.md) | A web UI, not a terminal UI. Most agent products are web apps, and a browser is easier to inspect while learning. |
| [0002](docs/adr/0002-run-locally-as-a-coding-agent.md) | Runs locally as a coding agent. A real filesystem and shell give real tools without inventing a business domain. |
| [0003](docs/adr/0003-vercel-ai-sdk-and-ai-gateway.md) | Vercel AI SDK and AI Gateway. The SDK provides the stream the frontend consumes, and the gateway gives many models through one interface. |
| [0004](docs/adr/0004-toolloopagent-as-the-abstraction-level.md) | `ToolLoopAgent` as the abstraction level. Not a framework above it, not a hand-written loop below it. |
| [0005](docs/adr/0005-permission-modes-enforced-on-the-server.md) | Three permission modes, enforced on the server. |
| [0006](docs/adr/0006-server-owns-the-history-client-sends-actions.md) | The server owns the history. The client sends one action per request. |
| [0007](docs/adr/0007-chat-title-as-a-data-part-in-the-stream.md) | The chat title travels as a data part in the response stream, not by polling. Replacement pending since 0008. |
| [0008](docs/adr/0008-resumable-streams-separate-the-run-from-the-connection.md) | Resumable streams. A run is separate from the connection, so chats keep running in the background. |
| [0009](docs/adr/0009-file-writes-approved-by-reviewed-diff.md) | File writes are approved against a reviewed diff. |

## Run

You need Node.js, pnpm and a [Vercel AI Gateway](https://vercel.com/ai-gateway) API key. The repo does not pin a Node version.

```sh
pnpm install
cp .env.example .env   # add your AI_GATEWAY_API_KEY
pnpm dev               # starts server and web together
```

Open http://localhost:5173.

The server stores chats in `apps/server/data/byo.sqlite`. Set `DATABASE_PATH` in `.env` to use another file. A relative path resolves from `apps/server`.

Run `pnpm typecheck` to type-check both apps. The tests run per app with `pnpm --filter @byo/server test` and `pnpm --filter @byo/web test`.

## Debug the backend

In VS Code or Cursor, open the repository root, select **App: debug backend** in Run and Debug, and press F5. This runs `pnpm dev`, starts both apps and attaches the debugger to the backend. Stop any running `pnpm dev` first so the ports are free. The server still restarts on save.

In `apps/server/src/application/chat-turns.ts`, right-click the gutter next to the `switch` inside `trackUsage`, choose **Add Conditional Breakpoint** and enter:

```js
part.type === "finish"
```

Send a chat message. Execution pauses there when the response finishes. Inspect `part` in Variables or add `part.totalUsage` to Watch. For per-step usage, use `part.type === "finish-step"` and inspect `part.usage`. Press F5 to resume. Breakpoints live in the editor, so the code needs no `debugger` statements or logging.

To attach to a backend started from a terminal, run `pnpm --filter @byo/server dev:debug`, then select **Backend: attach to port 9229** and press F5. Start the frontend separately with `pnpm --filter @byo/web dev`. The inspector listens only on `127.0.0.1:9229` and reconnects after a backend restart. Other Node inspector clients can connect to the same port.

## Status and what is next

The project is in development. I build it in this order, one concept at a time:

1. Plain chat. Done.
2. Chats stored in SQLite. Done.
3. Tools with approval. Done.
4. MCP servers, skills and `AGENTS.md` support. Planned.
5. Subagents. Planned.
6. Memory and compaction. Planned.
7. Evaluations. Planned.

Known open problems:

- The chat title does not update live in every case. Sending it on the chat's stream ([ADR 0007](docs/adr/0007-chat-title-as-a-data-part-in-the-stream.md)) worked until runs became resumable ([ADR 0008](docs/adr/0008-resumable-streams-separate-the-run-from-the-connection.md)). A new delivery for the title is planned and will get its own ADR.
- Regenerating a response is not supported yet. The transport in [`chat-transport.ts`](apps/web/src/api/chat-transport.ts) rejects that request.
- Runs live in server memory. A server restart drops any run in progress, and the server saves a response only when its run ends.
- Tools run as the server process on the real machine, with no sandbox and no limit on paths or working directory. The permission modes are the only guard.
