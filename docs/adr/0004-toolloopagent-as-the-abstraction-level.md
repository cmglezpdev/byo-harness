# 4. Use `ToolLoopAgent` as the abstraction level for the agent loop

- Status: accepted
- Date: 2026-11-15

## Context

[ADR 0003](0003-vercel-ai-sdk-and-ai-gateway.md) settles on the AI SDK. Within it, the loop can still live at different heights. Each layer owns a different share of the work:

1. A provider SDK. The loop, the tool mapping, the streaming and every provider quirk are mine.
2. AI SDK core, with `streamText`, `stopWhen` and `prepareStep`. Providers and streaming are normalized, and the loop can still be a `for` over steps that I write.
3. `ToolLoopAgent`. The loop and tool execution come built, and the agent streams in the SDK's UI message format.
4. Agent frameworks on top of the AI SDK, such as eve, which add durable sessions, channels and much of the product around the loop.

## Decision

The server uses `ToolLoopAgent`. [`createChatAgent`](../../apps/server/src/infrastructure/ai/agent.ts) builds one agent at startup, and the chat route streams it to the browser with `createAgentUIStreamResponse`. There is no hand-written loop over `streamText` and no framework above the agent.

## Why

Layers 2 and 4 are both extremes when the goal is to learn. The loop at the center of an agent is nothing special. It is a model call, a check for tool calls, tool execution, the history sent again, and a step limit. [How the agent loop works](../how-the-agent-loop-works.md) writes it out. I can learn it and then rely on a small layer for it.

Going one layer down would spend my time on that loop again. The typical version calls the streaming function once per step inside a `for` loop and stitches the steps into one stream for the client.

Going one layer up would hide the parts I want to build and understand myself. `ToolLoopAgent` stops at the loop. The loop and the stream format come built, and the rest of the product is still mine to build. A framework at layer 4 would hand me its own version of that product, and building it is what this project is for.

## Alternatives I considered

A hand-written loop over `streamText` at layer 2. It lost because it puts my time into the one part of the system I already understand.

A provider SDK at layer 1. [ADR 0003](0003-vercel-ai-sdk-and-ai-gateway.md) rejects it.

eve at layer 4, a framework built on the AI SDK. It lost because it decides the product around the loop for me, and that is the part I want to write myself.

## Consequences

The loop is not visible in this repo. A reader who wants to know when the agent stops must trust the explanation doc or read the SDK in `node_modules/ai`. For example, the server sets no `stopWhen`, so every turn runs under the agent's default of `isStepCount(20)`, and no line of code states that limit.

When the SDK's loop does something I do not want, the fix is a hook, not an edit. The hooks are `prepareCall`, `prepareStep`, `stopWhen` and `toolApproval`. Data the SDK has no slot for has to travel through one it does have.
