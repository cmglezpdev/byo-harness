# Streaming from the model to the chat UI

A turn in this project is a stream of small JSON events that travels from the model provider to the browser. There are two different streams on that path. The AI SDK on the server produces a model stream. The browser receives a UI message stream. This document explains the difference, the order of the events on the wire and how an answer from the user travels back to the model.

![The model stream on the server becomes a UI message stream over SSE, which useChat folds into UIMessage parts, and UI messages become model messages again before the next model call](diagrams/stream-layers.png)

## The model stream is not enough for a UI

The model produces only text, reasoning and tool calls. A chat UI needs more than that. It has to know which message the text belongs to. It needs a state for every tool call, so it can show a spinner, an approval card or a result. It needs to know that a step ended, what the turn cost and when the whole turn is over. Some of those events do not come from the model at all. A tool approval request comes from the agent loop on the server. A tool result comes from code that ran on the server. The chat title comes from a second model call.

So the server does not forward the model stream. It converts the stream into another protocol that describes a message under construction. In AI SDK v7 the first protocol is `TextStreamPart` and the second is `UIMessageChunk`. Both are union types in the installed package, in `apps/server/node_modules/ai/dist/index.d.ts`.

## Two layers with different jobs

`ToolLoopAgent.stream()` returns `TextStreamPart` values. The SDK has already normalized each provider's wire format into these parts. `toUIMessageStream`, which `createAgentUIStream` calls, maps them to `UIMessageChunk` values one by one. These are the parts this project produces and what each one becomes:

| Model stream (`TextStreamPart`) | UI stream (`UIMessageChunk`) |
| --- | --- |
| `start` | `start`, with a `messageId` and message metadata |
| `start-step` | `start-step` |
| `text-start`, `text-delta`, `text-end` | the same names, but the delta field is `delta`, not `text` |
| `reasoning-start`, `reasoning-delta`, `reasoning-end` | the same names |
| `tool-input-start`, `tool-input-delta` | the same names, keyed by `toolCallId`, with the delta in `inputTextDelta` |
| `tool-input-end` | dropped |
| `tool-call` | `tool-input-available`, with the parsed input |
| `tool-approval-request` | `tool-approval-request`, with a flat `toolCallId` |
| `tool-result`, `tool-error`, `tool-output-denied` | `tool-output-available`, `tool-output-error`, `tool-output-denied` |
| `finish-step`, with usage | `finish-step`, empty |
| `finish`, with total usage | `finish`, with the finish reason and message metadata |
| `error` | `error`, with an `errorText` from the `onError` callback |

The UI stream also has chunks that the model stream has no counterpart for. `message-metadata` updates the metadata of the message mid-stream. `data-*` chunks carry custom data. The UI `finish-step` carries no usage. Token counts and cost reach the browser only when the server puts them into metadata.

## A plain text answer

The server builds the UI stream in [`chat-turns.ts`](../apps/server/src/application/chat-turns.ts). `createUIMessageStream` opens the outer stream, and `writer.merge` pipes the agent's stream into it. `createAgentUIStream` runs the agent and returns the UI chunks. The route in [`chat-routes.ts`](../apps/server/src/presentation/chat-routes.ts) passes the stream to `createUIMessageStreamResponse`. That function sends every chunk as a server-sent event, a `data: {json}` frame, and ends with `data: [DONE]`. The response carries `UI_MESSAGE_STREAM_HEADERS`, which set `content-type: text/event-stream` and `x-vercel-ai-ui-message-stream: v1`.

A short answer looks like this on the wire, one chunk per line, trimmed:

```jsonl
{"type":"start","messageId":"msg-Q2kf8a","messageMetadata":{"model":"anthropic/claude-sonnet-5.5","effort":"medium"}}
{"type":"start-step"}
{"type":"text-start","id":"t1"}
{"type":"text-delta","id":"t1","delta":"Hono is a small"}
{"type":"text-delta","id":"t1","delta":" web framework."}
{"type":"text-end","id":"t1"}
{"type":"message-metadata","messageMetadata":{"stepUsage":[{"finishReason":"stop","usage":{}}]}}
{"type":"finish-step"}
{"type":"finish","finishReason":"stop","messageMetadata":{"usage":{"costUsd":0.0012}}}
```

The start, delta and end triple exists so the UI can open a text part, grow it and then mark it done. A reasoning block follows the same pattern with `reasoning-*` chunks.

## A tool call that needs approval

A tool call that needs permission takes two HTTP requests. The first request streams until the agent loop stops at the approval:

```jsonl
{"type":"start","messageId":"msg-Q2kf8a","messageMetadata":{"model":"anthropic/claude-sonnet-5.5","effort":"medium"}}
{"type":"start-step"}
{"type":"tool-input-start","toolCallId":"call_1","toolName":"bash"}
{"type":"tool-input-delta","toolCallId":"call_1","inputTextDelta":"{\"command\":"}
{"type":"tool-input-delta","toolCallId":"call_1","inputTextDelta":"\"pnpm test\"}"}
{"type":"tool-input-available","toolCallId":"call_1","toolName":"bash","input":{"command":"pnpm test"}}
{"type":"tool-approval-request","approvalId":"aitxt-7Hc2","toolCallId":"call_1"}
{"type":"message-metadata","messageMetadata":{"stepUsage":[{"finishReason":"tool-calls","usage":{}}]}}
{"type":"finish-step"}
{"type":"finish","finishReason":"tool-calls","messageMetadata":{"usage":{}}}
```

The model sent only the tool call. The SDK emitted `tool-approval-request` because the agent's `toolApproval` setting asks for user approval for this tool in the current permission mode. Which tools need approval is covered in [Tools and permissions](tools-and-permissions.md).

When the approval chunk arrives, the browser renders the approval card. The user clicks **Approve** or **Deny**. `addToolApprovalResponse` from `useChat` moves the tool part to `approval-responded` in local state. `sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses` then starts the next request on its own.

The browser does not send the message back. `useChat` hands the whole message list to the transport, and [`chat-transport.ts`](../apps/web/src/api/chat-transport.ts) reduces it to an action:

```json
{ "chatId": "c1", "model": "anthropic/claude-sonnet-5.5", "effort": "medium", "permissionMode": "supervised",
  "type": "tool-approvals", "approvals": [{ "approvalId": "aitxt-7Hc2", "approved": true }] }
```

The server loads the history from SQLite and applies the action in [`chat-action.ts`](../apps/server/src/domain/chat-action.ts). It checks that every pending approval gets exactly one answer, and it moves those tool parts to `approval-responded`. [ADR 0006](adr/0006-server-owns-the-history-client-sends-actions.md) explains why the server owns the history. An answer can carry a `reason` field. The current UI does not ask for one when the user denies a call.

The second request continues the same message. The `start` chunk repeats the `messageId`, because the last message in the history is an assistant message. The SDK runs the approved tool before it calls the model again, so the tool result comes before the next step:

```jsonl
{"type":"start","messageId":"msg-Q2kf8a","messageMetadata":{"model":"anthropic/claude-sonnet-5.5","effort":"medium"}}
{"type":"tool-output-available","toolCallId":"call_1","output":{"content":"42 tests passed","isError":false}}
{"type":"start-step"}
{"type":"text-start","id":"t2"}
{"type":"text-delta","id":"t2","delta":"All 42 tests pass."}
{"type":"text-end","id":"t2"}
{"type":"message-metadata","messageMetadata":{"stepUsage":[{"finishReason":"stop","usage":{}}]}}
{"type":"finish-step"}
{"type":"finish","finishReason":"stop","messageMetadata":{"usage":{}}}
```

A denial produces `tool-output-denied` in the same position, and the model then answers knowing the call did not run.

![Request one streams until tool-approval-request and ends, the user answers, the browser posts a tool-approvals action, and request two starts with tool-output-available before the model's next step](diagrams/stream-timeline-tool-approval.png)

## How chunks become message parts

The React components never read chunks. `useChat` folds them into `UIMessage` objects, and the components render `message.parts`. `text-start` pushes a text part with `state: "streaming"`, each `text-delta` appends to it, and `text-end` sets its state to `done`. `start-step` pushes a `step-start` part. A tool call becomes one part of type `tool-bash`, whose `state` moves through `input-streaming`, `input-available`, `approval-requested`, `approval-responded` and `output-available` or `output-denied`. During `input-streaming`, `useChat` parses the partial JSON, so the input is readable before it is complete.

[`assistant-response.tsx`](../apps/web/src/components/assistant-response.tsx) splits the parts into reasoning and tool steps and text, and [`tool-call.tsx`](../apps/web/src/components/tool-call.tsx) renders one tool part per state. The tool state machine is explained in [Tools and permissions](tools-and-permissions.md).

The dev panel in the web app shows both sides at once. The Events section logs every SSE frame as it arrives, through `loggingFetch` in [`event-log.ts`](../apps/web/src/lib/event-log.ts). The Messages section shows the `UIMessage` objects those frames built.

## The trip back to model messages

The model never sees UI messages. `createAgentUIStream` validates the UI messages against the agent's tools and calls `convertToModelMessages` before it calls `agent.stream()`. No code in this project calls `convertToModelMessages` directly. For the approval above, the model receives the assistant message with the `tool-call` and then a `tool` message with the `tool-result`. The approval answer itself is dropped from the prompt. A denied call reaches the model as a `tool-result` whose output is `execution-denied` with the reason.

At the end of each request, the `onEnd` callback of `createAgentUIStream` gets the finished `responseMessage`, and the server saves it to SQLite. That saved message is the history the next action applies to. Reconnecting to a stream that is still running is a separate topic, covered in [Resumable chat streams](resumable-chat-streams.html) and [ADR 0008](adr/0008-resumable-streams-separate-the-run-from-the-connection.md).

## Metadata and custom data parts

Message metadata rides on the stream. `createAgentUIStream` calls the `messageMetadata` callback with every model part. This project returns the model and effort on `start`, the usage of each step so far on `finish-step` and the turn's total usage and cost on `finish`. The SDK attaches the values for `start` and `finish` to those chunks and sends the value for `finish-step` as a separate `message-metadata` chunk. On the client, the values merge into `message.metadata`, typed as `ChatMetadata` in [`types.ts`](../apps/web/src/lib/types.ts), and the usage footer reads them.

A stream can also carry a custom `data-*` chunk at any point. For a new chat, the server generates a title in parallel with the answer and writes it into the same stream:

```ts
writer.write({
  type: "data-chat-title",
  data: { chatId: chat.id, title },
  transient: true,
});
```

The chunk arrives whenever the title model answers, which can be before, during or after the agent's chunks. `transient: true` tells `useChat` to pass the chunk to `onData` and not add it to `message.parts`. The `onData` handler in [`App.tsx`](../apps/web/src/App.tsx) refreshes the chat list when it sees `data-chat-title`. The `ChatData` type in `types.ts` declares the payload, so `part.data` is typed. [ADR 0007](adr/0007-chat-title-as-a-data-part-in-the-stream.md) explains why the title travels in the stream.
