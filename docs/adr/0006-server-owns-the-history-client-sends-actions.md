# 6. The server owns the chat history and the client sends one action per request

- Status: accepted
- Date: 2026-11-16
- Note: the reasoning in this record is reconstructed from the code and the commit history. It is pending the author's review.

## Context

`useChat` keeps the conversation as a list of `UIMessage` objects in the browser. With no customization, `DefaultChatTransport` posts that whole list on every request. The server works that way so far. Its request schema accepts `messages` as an array of unknown values, the agent runs on them, and nothing is saved. A chat is gone when the tab closes.

## Decision

The server keeps every chat in SQLite through Drizzle and is the only owner of the history. Each `UIMessage` is stored whole, with its `parts` and `metadata` as JSON.

Each `POST /api/chat` carries the chat id, the model settings and one action:

- `user-message`, with the new message's id and its text parts.
- `tool-approvals`, with an `approvalId`, `approved` and an optional `reason` for each answer.

In the browser, [`toChatAction`](../../apps/web/src/api/chat-transport.ts) builds the action from the end of the local message list inside `prepareSendMessagesRequest`. The server loads the stored history, applies the action with [`applyChatAction`](../../apps/server/src/domain/chat-action.ts), saves the changed message before the agent runs, and saves the response in `onEnd`. `GET /api/chats/:chatId/messages` returns a stored chat.

## Why

The client may change two things in a chat, its own text and its answers to approvals. Roles, tool inputs and assistant text are the server's to write. With the whole list in the request, the client could mark a tool call as approved or send a tool result it made up. This request has no field for either, and the schema accepts only text parts for a user message.

Each action is checked against the stored history. `applyChatAction` rejects a new message while approvals are pending, and a message id that already exists. Approval answers must cover every pending approval exactly once, with no unknown ids.

Saving the changed message before the agent runs keeps what the user did if the stream fails or is stopped. Messages are stored whole, not split into columns, because `UIMessage` part shapes change between AI SDK versions.

## Alternatives I considered

The SDK default, with the full list on every request and a stateless server. A chat does not outlive the tab, and the server has to trust the approval state the client sends.

Sending the full list and also saving it, as in the persistence example of the AI SDK docs. The client would send history the server already has, and the server would have to choose which copy to trust on every request.

## Consequences

The browser's message list and the database can disagree, and the database wins. `useChat` adds a user message to its local list before the request. If the server rejects the action, for example with a 409, the message stays on screen but is not stored. Reopening the chat shows the stored version.

Regenerating or editing an earlier message is not supported. `toChatAction` throws on the `regenerate-message` trigger, and no action type removes or replaces stored messages.

Stored messages use the SDK's `UIMessage` shape. If an SDK release changes that shape, the stored chats need a data migration ([ADR 0003](0003-vercel-ai-sdk-and-ai-gateway.md)).
