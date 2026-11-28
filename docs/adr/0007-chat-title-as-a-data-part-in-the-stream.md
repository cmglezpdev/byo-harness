# 7. Send the generated chat title as a data part in the chat stream

- Status: accepted
- Date: 2026-11-17

## Context

When the first message of a chat arrives, the server creates the chat with a provisional title, the message text cut at 60 characters. A better title comes from a second model call with `generateText`, with reasoning off, a 10 second timeout and no retries.

That call finishes at some point while the agent is answering. The sidebar has to learn the new title when it is ready.

## Decision

The generated title reaches the browser as a custom data part on the chat's own response stream. The server saves the title and writes one `data-chat-title` chunk into the stream that carries the answer. In the browser, the `onData` callback of `useChat` sees that type and refreshes the chat list.

```ts
writer.write({
  type: "data-chat-title",
  data: { chatId, title },
  transient: true,
});
```

[Streaming from the model to the chat UI](../streaming.md#metadata-and-custom-data-parts) explains how metadata and custom data parts travel on the stream.

## Why

I had three ways to get the title to the browser. Poll after sending. Skip the live update and let the title appear on the next refresh. Or use the stream that is already open.

A UI message stream accepts a custom event at any moment, so I use the stream. The main model streams its answer to the frontend. In the meantime a second model generates the title. When the title is ready, the server writes a custom event into the same stream. The stream behaves like a queue. The event goes in after whatever chunks are already there and travels down to the browser with them.

The frontend picks the event out by its type and updates the title. Because the chunk is marked `transient`, `useChat` hands it to `onData` and does not add it to the message, so it never becomes part of the conversation or the saved history.

## Alternatives I considered

Polling the chat list after the first message. It needs a timer, an interval and a stop condition to learn something the server knows the moment it happens.

No live update, so the title shows on the next reload. The server has the title and a stream open to the browser, so there is no reason to make the user wait for a refresh.

## Consequences

The title depends on the browser reading that chat's stream. The connection and the generation live and die together, so the reader of the answer is also the reader of the title.

The stream stays open until the title call returns. If the agent finishes first, the chat stays in the `streaming` state until the title arrives or the call fails.

The title call uses the request's abort signal. A stop, a failed call or the timeout leaves the provisional title in the database and in the sidebar.
