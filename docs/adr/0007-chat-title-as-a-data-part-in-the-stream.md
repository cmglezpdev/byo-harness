# 7. Send the generated chat title as a data part in the chat stream

- Status: accepted, replacement pending. [ADR 0008](0008-resumable-streams-separate-the-run-from-the-connection.md) removed the assumption this decision rests on. A later ADR will record the new way to deliver the title and supersede this one.
- Date: 2026-11-17

## Context

When the first message of a chat arrives, [`openChat`](../../apps/server/src/application/chat-turns.ts) creates the chat with a provisional title, the message text cut at 60 characters by `toChatTitle`. A better title comes from a second model call. [`generateChatTitle`](../../apps/server/src/infrastructure/ai/title-generator.ts) calls `generateText` on GPT-6 Luna, one of the two cheapest models in the list, with reasoning off, a 10 second timeout and no retries.

That call finishes at some point while the agent is answering. The browser has to find out when.

## Decision

The title travels on the response stream of the chat it names. `execute` hands the agent stream to `writer.merge(...)` and then awaits `nameChat`, which generates the title, saves it with `setTitleIfUnchanged` and writes one chunk:

```ts
writer.write({
  type: "data-chat-title",
  data: { chatId, title },
  transient: true,
});
```

In [`App.tsx`](../../apps/web/src/App.tsx), the `onData` callback of `useChat` sees `data-chat-title` and calls `chatList.refresh()`. It ignores the title inside the event. It fetches `GET /api/chats` again, and the sidebar shows what the database holds.

## Why

The chat already has a stream open to the browser, and a UI message stream accepts a custom chunk at any moment. `writer.merge` does not block. It starts a loop that copies the agent's chunks into the output, so `nameChat` runs at the same time as the agent. Each chunk joins the queue when it is written. The title usually arrives while the answer is still streaming, and the sidebar updates with no extra request.

`transient: true` keeps the chunk out of the conversation. In `processUIMessageStream` of `ai@7.0.173`, a transient data chunk goes to `onData` and is never added to `message.parts`, so it is never saved with the assistant message.

`setTitleIfUnchanged` writes only while the stored title is still the provisional one. If the user renamed the chat in the meantime, the rename wins and no event is sent.

## Alternatives I considered

Polling the chat list after the first message. It needs a timer, an interval and a stop condition to learn something the server knows the moment it happens.

No live update, so the title shows on the next reload. The server had the title and a stream open to the browser, so there was no reason to wait.

A second connection for notifications, SSE or a WebSocket that the whole app listens to. It would carry events for any chat, not only the open one. It is a new endpoint with its own lifecycle for one event, when the chat stream already reached the browser.

## Consequences

The stream stays open until `nameChat` returns, so the chat can show `streaming` after the agent finished. A failure, the timeout or a stop leaves the provisional title, which **Regenerate title** in the sidebar menu can replace.

The title reaches the browser only if someone reads that chat's stream to the end. When I made this decision that was always true, because the stream and the run died together, and the title updated every time. [ADR 0008](0008-resumable-streams-separate-the-run-from-the-connection.md) separated the run from the connection on purpose, so chats can keep running in the background. That removed the assumption, and this way of delivering the title is no longer reliable. I am not patching it. The title needs a delivery that does not depend on one chat's stream, and a later ADR will record it.

This is how the event gets lost today.

![Sequence diagram in which the user leaves a new chat before its title is ready, the server saves the title and writes the event into a run with no subscriber, and on return the stream endpoint answers 204, so the sidebar keeps the provisional title](../diagrams/chat-title-lost-event.png)

1. The user sends the first message of chat A and opens chat B before the title is ready.
2. `useChat` builds a `Chat` for B and calls `stop()` on A's, which closes the POST connection. `Chat` calls `onFinish` with `isAbort: true`, so the sidebar refreshes once and shows the provisional title.
3. The run continues on the server. `nameChat` saves the title in SQLite and writes `data-chat-title` into the run buffer. No subscriber is attached, and `useChat` listens only to the open chat.
4. If the user returns while the run is still going, `GET /api/chat/A/stream` replays the buffer, title included. `onData` fires and the sidebar is fixed.
5. If the user returns after the run ended, the endpoint answers 204. `Chat.resumeStream` returns without calling `onData` or `onFinish`, and the history request does not touch the list.

In case 5 the database has the right title and the sidebar does not, until something else calls `refresh()`. Another chat's `onFinish`, a rename, archive or delete, or a page reload all do.
