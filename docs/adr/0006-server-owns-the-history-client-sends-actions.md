# 6. The server owns the chat history and the client sends one action per request

- Status: accepted
- Date: 2026-11-16

## Context

`useChat` keeps the conversation as a list of `UIMessage` objects in the browser. With no customization, `DefaultChatTransport` posts that whole list on every request, as `{ id, messages, trigger, messageId }` plus any extra body fields. The server reads the list, runs the model on it and stores nothing. The first version of this server worked that way. Its request schema accepted `messages` as an array of unknown values, and nothing was saved.

A stateless server forgets a chat when the tab closes. I wanted chats to stay after that.

## Decision

The server keeps every chat in SQLite through Drizzle and is the only owner of the history. The `messages` table stores each `UIMessage` with its position, and its `parts` and `metadata` as JSON.

Each `POST /api/chat` carries the chat id, the model settings and one action:

- `user-message`, with the new message's id and its text parts.
- `tool-approvals`, with an `approvalId`, `approved` and an optional `reason` for each answer.

In the browser, [`toChatAction`](../../apps/web/src/api/chat-transport.ts) reads the action from the end of the local message list inside `prepareSendMessagesRequest`. On the server, [`start`](../../apps/server/src/application/chat-turns.ts) loads the stored history, and [`applyChatAction`](../../apps/server/src/domain/chat-action.ts) applies the action to it. `start` saves the new or updated message before the agent runs. `onEnd` saves the response.

## Why

The server checks every action against the history it stored. `applyChatAction` rejects a new message while approvals are pending, and it rejects a message id that already exists. Approval answers must cover every pending approval in the last assistant message exactly once, with no unknown ids. With the full list in the request, the client could mark any tool call as approved or send an assistant message with a tool result it made up. Here the request has no field for either. The request schema accepts only text parts for a user message, and it strips any other field.

Earlier messages cannot change from the client, because the client never sends them. The request also stays the same size as the chat grows.

Other features read the stored chat. Opening a chat loads its messages with `GET /api/chats/:chatId/messages`. The sidebar lists chats from the `chats` table, and the title is a column there ([ADR 0007](0007-chat-title-as-a-data-part-in-the-stream.md)). A resumed run only holds the answer in progress, and the rest of the conversation comes from the database ([ADR 0008](0008-resumable-streams-separate-the-run-from-the-connection.md)).

## Alternatives I considered

The SDK default, with the full list on every request and a stateless server. It has no place to keep a chat between visits. The server also has to trust the approval state the client sends, or verify it some other way.

Sending the full list and also saving it. This is the shape of the persistence example in the AI SDK docs, where `onEnd` saves the messages. The client would still send history the server already has, and the server would have to choose which copy to trust on every request.

## Consequences

The browser's message list and the database can disagree, and the database wins. `useChat` adds a user message to its local list before the request. If the server rejects the action, for example with a 409, the message stays on screen but is not stored. Reopening the chat shows the stored version.

Regenerating or editing an earlier message is not supported. `toChatAction` throws on the `regenerate-message` trigger, and no action type can remove or replace stored messages. The repository has a `deleteMessages` method, but nothing calls it yet.

Stored messages use the SDK's `UIMessage` shape, with `parts` saved as JSON. If an SDK release changes that shape, the stored chats need a data migration ([ADR 0003](0003-vercel-ai-sdk-and-ai-gateway.md)).
