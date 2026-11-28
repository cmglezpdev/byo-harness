# 8. Keep a response running on the server, separate from the connection that started it

- Status: accepted
- Date: 2026-11-21

## Context

A response lives exactly as long as the HTTP request that asks for it. Leaving a chat unmounts its component, and `useChat` calls `stop()`, which aborts the fetch. The agent's `abortSignal` is the request's signal, so the cancellation reaches the backend, cancels the model's stream and stops the work.

## Decision

A response in progress is a run that belongs to the server. The connection that started it is one reader among any number.

The server keeps one run per chat id in memory and records every chunk. `GET /chat/:chatId/stream` replays those chunks and then follows the run live, or answers 204 when no run exists. `useChat` runs with `resume: true`, so opening a chat asks for its run. [Resumable chat streams](../resumable-chat-streams.html) explains the mechanism.

## Why

I want several chats running at the same time in the background, without staying inside each one. With the run tied to the connection, leaving a chat stops its work, so that is impossible.

So the work has to outlive the connection. The agent and the title call take the run's own abort signal instead of the request's, and the server reads the stream to the end itself. Closing a connection then only removes one reader. Finished messages still come from the database ([ADR 0006](0006-server-owns-the-history-client-sends-actions.md)), so the buffer only holds the answer being generated.

## Alternatives I considered

Keeping the run tied to the connection, which is the default behavior of `useChat` and `createUIMessageStreamResponse`. It rules out background chats.

The design in the AI SDK guide "Chatbot Resume Streams". It stores the stream in Redis through the `resumable-stream` package. Redis lets a request find a run that another server instance started. This server is one local Node process ([ADR 0002](0002-run-locally-as-a-coding-agent.md)), so a `Map` does the same job without another service.

A job queue, with the browser polling for the result. Polling would replace the live chunks `useChat` already renders with snapshots.

## Consequences

Runs live in process memory. A server restart loses every run in progress, and the chat keeps the user message with no answer. The `Map` is not shared, so it works for one process only.

The buffer keeps every chunk until the run ends, and each reconnect replays all of it, large tool outputs included.

Closing a tab stops nothing. Stop is an explicit `POST /chat/:chatId/stop`, and deleting a chat also stops its run. A client that returns to a running chat is `ready` until the resume request answers, so the server rejects a second run for the same chat with 409.

Opening a chat sends two independent requests, one for saved messages and one for the run. Two cases there are untested. One is a history response that lands in the middle of a replay. The other is resuming a run that continues a message after a tool approval.

This decision removes the assumption [ADR 0007](0007-chat-title-as-a-data-part-in-the-stream.md) rests on. The title event travels on the chat's stream, and a run that continues with no reader can write that event when nobody is listening. If the user leaves a new chat before its title is ready and returns after the run ended, the stream endpoint answers 204 and nothing replays the event. The database has the generated title, and the sidebar keeps the provisional one. I accept that cost for background chats. Title delivery needs a new decision, which I will record in its own ADR.

The diagram shows that case.

![Sequence diagram. The browser posts the first message of chat A and the server starts the title model beside the agent. The user opens chat B, so chat.stop() closes the POST connection and the sidebar refetches the list with the provisional title. The title model returns, the server saves the title in SQLite and writes data-chat-title only into the run's chunks. After the run ends the user opens chat A again, GET /api/chat/A/stream answers 204, no onData or onFinish fires, and the sidebar still shows the provisional title until the list is fetched again](../diagrams/chat-title-lost-event.png)
