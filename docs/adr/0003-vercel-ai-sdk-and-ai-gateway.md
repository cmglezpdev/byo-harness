# 3. Build on the Vercel AI SDK and reach models through the AI Gateway

- Status: accepted
- Date: 2026-11-15

## Context

The server calls a model, runs tools in a loop, and streams each turn to a React UI that renders text, reasoning and tool calls as they arrive. I also want to try models from several providers.

A provider SDK, such as the Anthropic SDK or the OpenAI SDK, talks to one provider's API. The Vercel AI SDK puts one API over many providers and also defines how a turn travels to the browser. An earlier version of this project called a provider SDK directly and wrote the loop, the tool mapping, the streaming and the event protocol to the UI by hand.

## Decision

The server uses the AI SDK `ai` package, version 7. The browser uses `useChat` from `@ai-sdk/react`.

Models are AI Gateway ids in `provider/model` form, such as `openai/gpt-6-luna`. The agent passes the id as a plain string. The SDK resolves a string model through its global provider, which is the AI Gateway because this repo does not override `globalThis.AI_SDK_DEFAULT_PROVIDER`. The gateway reads `AI_GATEWAY_API_KEY`, which [`config.ts`](../../apps/server/src/infrastructure/config.ts) requires at startup.

## Why

The main reason is the stream to the frontend. A provider SDK gives access to its models through its own API, and I could even point it at the AI Gateway. It does not give a data stream that a frontend can consume. That part is tedious to write. Each provider streams text deltas, tool call arguments and reasoning in its own event shape. Something has to turn them into a protocol the browser understands, and the client has to rebuild messages from it.

The AI SDK already has that protocol. On the server, `createAgentUIStreamResponse` runs the agent and sends its steps as UI message chunks over server-sent events. On the client, `useChat` reads those chunks and rebuilds `UIMessage` objects with typed parts for text, reasoning and tool calls. With that in place, I see no reason to invent my own events. [Streaming](../streaming.md) follows a turn through this path.

The second reason is model choice. The AI Gateway puts models from many providers behind one interface. Switching models is a different id string, with no provider-specific code in the server.

## Alternatives I considered

The Anthropic SDK or the OpenAI SDK, used directly. It lost because it leaves the frontend stream to me, along with the loop and the tool mapping.

A provider SDK pointed at the AI Gateway. It would solve model choice, and it lost for the same reason. The frontend stream is still missing.

## Consequences

The SDK covers model access and the stream format. The rest of the product around them is still mine to build.

The wire format and the message shape belong to the SDK. The frontend renders `UIMessage` parts as the SDK defines them, so a change to the part format in a new SDK version touches both apps.

The SDK moves fast. Version 7 renamed `stepCountIs` to `isStepCount`, `system` to `instructions`, `onFinish` to `onEnd` and `fullStream` to `stream`, and keeps the old names only as deprecated aliases. An upgrade is a migration pass over both apps.

The gateway is one more network hop and one more vendor. Every model call depends on it.
