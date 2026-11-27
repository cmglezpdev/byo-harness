# 3. Build on the Vercel AI SDK and reach models through the AI Gateway

- Status: accepted
- Date: 2026-11-15

## Context

The server calls a model, runs tools in a loop, and streams each turn to a React UI that renders text, reasoning, tool calls and approval requests as they arrive. I also wanted to try models from several providers in the same chat.

A provider SDK, such as the Anthropic SDK or the OpenAI SDK, talks to one provider's API. The Vercel AI SDK puts one API over many providers and also defines how a turn travels to the browser. I have built the first kind before. An earlier version of this project called a provider SDK directly, and I wrote the loop, the tool mapping, the provider-specific streaming and my own event protocol to the UI by hand.

## Decision

The server uses the AI SDK `ai` package, version 7. The browser uses `useChat` from `@ai-sdk/react` with a `DefaultChatTransport`.

Models are AI Gateway ids such as `anthropic/claude-sonnet-5.5`, listed in [`models.ts`](../../apps/server/src/domain/models.ts). The agent passes the id as a plain string. The SDK resolves a string model through its global provider, which is the AI Gateway because this repo does not override `globalThis.AI_SDK_DEFAULT_PROVIDER`. The gateway reads `AI_GATEWAY_API_KEY`, which [`config.ts`](../../apps/server/src/infrastructure/config.ts) requires at startup.

## Why

The main reason is the stream to the frontend. A provider SDK gives access to its models through its own API, and I could even point it at the AI Gateway. It does not give a data stream that a frontend can consume. That part is tedious to write. Each provider streams text deltas, tool call arguments and reasoning in its own event shape, something has to turn them into a protocol the browser understands, and the client has to rebuild messages from it.

The AI SDK already has that protocol. On the server, `createAgentUIStream` turns the agent's steps into UI message chunks, `createUIMessageStream` lets me merge my own chunks such as usage metadata and the chat title, and `createUIMessageStreamResponse` sends the result as server-sent events. On the client, `useChat` rebuilds `UIMessage` objects with typed parts for text, reasoning and tool calls. With that base in place, I see no reason to invent my own events. [Streaming](../streaming.md) follows a turn through this path.

The second reason is model choice. `models.ts` lists nine models from seven providers behind one interface. Switching is a different id string, and the agent's `prepareCall` swaps the model per request with no provider-specific code.

## Alternatives I considered

The Anthropic SDK or the OpenAI SDK, used directly. It lost because it leaves the frontend stream to me, along with the loop and the tool mapping. I wrote all three by hand in the earlier version.

A provider SDK pointed at the AI Gateway. It would solve model choice, and it lost for the same reason. The frontend stream is still missing.

## Consequences

The wire format and the message shape belong to the SDK. The frontend renders `UIMessage` parts, and the database stores the same parts as JSON in the `messages` table defined in [`schema.ts`](../../apps/server/src/infrastructure/db/schema.ts). A change to the part format in a later SDK version touches the UI, the server and the stored history.

The SDK moves fast. Version 7 renamed `stepCountIs` to `isStepCount`, `system` to `instructions`, `onFinish` to `onEnd`, and `fullStream` to `stream`. An upgrade is a migration pass over both apps.

The gateway is one more network hop and one more vendor. Every model call depends on it, including the one that generates chat titles.

Features that only one provider or the gateway has go through `providerOptions`, an object keyed by provider name. The shared option types describe its values only as JSON, so a typo in a key does not fail the type check. The agent uses it for `{ gateway: { caching: "auto" } }`.

[ADR 0004](0004-toolloopagent-as-the-abstraction-level.md) records which layer of the SDK runs the loop.
