# byo-harness

A local coding-agent harness built on the Vercel AI SDK. It is a learning project.

- `apps/server`: Hono + AI SDK (`ToolLoopAgent`), listening on `127.0.0.1:3001`
- `apps/web`: Vite + React + shadcn AI Elements + `useChat`, on `localhost:5173` (proxies `/api` to the server)

## Run

```sh
pnpm install
cp .env.example .env   # add your AI_GATEWAY_API_KEY
pnpm dev               # starts server and web together
```

Open http://localhost:5173.

## Debug the backend

In VS Code or Cursor, open the repository root, select **App: debug backend**
in Run and Debug, and press F5. This runs `pnpm dev`, starts both apps, and
attaches the debugger to the backend. Stop any existing `pnpm dev` first to
free the application ports. The existing restart-on-save behavior still applies.

In `apps/server/src/presentation/chat-routes.ts`, right-click the gutter next to
the first `if` inside `messageMetadata`, choose **Add Conditional Breakpoint**,
and enter:

```js
part.type === "finish"
```

Send a chat message. When the response finishes, execution pauses there. Inspect
`part` in Variables or add `part.totalUsage` to Watch. For per-step usage, use
`part.type === "finish-step"` and inspect `part.usage`. Press F5 to resume.
Breakpoints live in the editor; no `debugger` statements or logging are needed.

To attach to a backend started from a terminal, run
`pnpm --filter @byo/server dev:debug`, then select **Backend: attach to port 9229**
and press F5. Start the frontend separately with `pnpm --filter @byo/web dev`.
The inspector listens only on `127.0.0.1:9229` and reconnects after a backend restart.
Other Node inspector clients can connect to the same port.

## Current state

Chat only: no tools and no storage. Every request sends the full history, and reloading the page starts a new chat.
