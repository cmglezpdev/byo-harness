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

## Current state

Chat only: no tools and no storage. Every request sends the full history, and reloading the page starts a new chat.
