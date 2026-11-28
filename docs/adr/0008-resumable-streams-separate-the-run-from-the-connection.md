# 8. Keep a response running on the server, separate from the connection that started it

- Status: accepted
- Date: 2026-11-21

## Context

Before this change, a response lived exactly as long as the HTTP request that asked for it. When I left a chat, `useChat` called `stop()` on that chat's `Chat` object, which aborted the fetch. The agent's `abortSignal` was the request's signal, and the cancel also travelled back up the stream to the agent. The model call stopped, and `onEnd` saved the partial answer.

I want several chats generating at the same time in the background, without staying inside each one. With the run tied to the connection, that was impossible.

## Decision

A response in progress is a run that belongs to the server. The connection that started it is one reader among any number. The server records every chunk of the run in memory, and any client can follow the run from its first chunk. [Resumable chat streams](../resumable-chat-streams.html) explains the mechanism in detail. The parts are these:

- [`ChatRun`](../../apps/server/src/application/chat-runs.ts) holds an `AbortController`, the buffer of SSE chunks and the connected subscribers. `ChatRuns` keeps one run per chat id in a `Map`.
- `POST /chat` passes `consumeSseStream` to `createUIMessageStreamResponse`. The SDK tees the SSE stream, sends one copy as the response and hands the other to `run.record`, which reads it to the end.
- `GET /chat/:chatId/stream` replays the buffer, then sends live chunks on the same response. It answers 204 when no run exists.
- `POST /chat/:chatId/stop` aborts the run.

On the client, `resume: true` makes `useChat` send that GET whenever it creates a `Chat` for a chat id. The transport sets `resumeStreamIsReplay: true`, the default of `DefaultChatTransport` in `ai@7.0.173`. It tells `Chat` to reset the streaming message at the first `start` chunk, because the replay starts from the beginning.

## Why

Leaving a chat must not stop its work. The connection reached the model by two routes, so two changes were needed. The agent and the title call now use `run.abort.signal` instead of the request's signal. The second copy of the tee keeps the source stream alive when the browser cancels its own copy. After both, closing a connection only removes one reader.

Replaying from the first chunk keeps the client simple. A new `Chat` has no streaming message, so it needs the whole answer in progress anyway. Finished messages come from the database ([ADR 0006](0006-server-owns-the-history-client-sends-actions.md)), so the buffer only holds the answer being generated.

## Alternatives I considered

Keeping the run tied to the connection, which is the default behavior of `useChat` and `createUIMessageStreamResponse`. It rules out background chats, the reason for this change.

The design in the AI SDK guide "Chatbot Resume Streams". It stores the stream in Redis through the `resumable-stream` package. The POST handler calls `createResumableStreamContext` inside `consumeSseStream` and saves an `activeStreamId` on the chat, and the GET handler calls `resumeExistingStream`. Redis lets a GET find a run that another server instance started. This server is one local Node process ([ADR 0002](0002-run-locally-as-a-coding-agent.md)), so a `Map` does the same job without another service to run.

A job queue, with the browser polling for the result. `useChat` already renders a UI message stream, and `resume: true` reuses that path. Polling would replace live chunks with snapshots.

## Consequences

Runs live in process memory. A server restart loses every run in progress, and `onEnd` never runs for them, so the chat keeps the user message and no answer. It also works for one server process only, because the `Map` is not shared.

The buffer keeps every chunk until the run ends, and each reconnect replays all of it. A long agent run with large tool outputs keeps all of that in memory.

Stopping is an explicit request now. The Stop button calls `POST /chat/:chatId/stop` and then closes its own connection. Closing a tab stops nothing. Deleting a chat also stops its run.

A client that returns to a running chat is `ready` until the GET answers. A send in that window would start a second run, so `start` checks `runs.isRunning` first and answers 409.

Opening a chat sends two independent requests, one for saved messages and one for the run. Two cases there are untested. One is a history response that lands in the middle of a replay. The other is resuming a run that continues a message after a tool approval.

This decision makes [ADR 0007](0007-chat-title-as-a-data-part-in-the-stream.md) obsolete. The chat title travels as an event on the chat's stream, and that design assumed someone reads the stream until the end. A run that outlives its connection breaks that assumption. If the user leaves before the title arrives and returns after the run ended, the sidebar keeps the provisional title. I accepted that cost for background chats. The title needs a new delivery, which a later ADR will record.
