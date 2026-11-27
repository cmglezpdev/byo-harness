# How the agent loop works

A tool-calling agent is a loop around a model call. Everything else in this repo sits around that loop: permissions, persistence, the stream to the browser. This doc describes the loop, shows where the AI SDK puts it, and explains why the server uses `ToolLoopAgent` instead of a loop written by hand.

## The loop in plain words

The user sends a request. The server sends it to the model together with the list of tools the model may call. The model answers with text, with tool calls, or with both. If it asked for tools, the server runs them and appends each result to the history. Then it sends the whole history to the model again. This repeats until a step comes back with no tool calls, or until a stop condition hits first, such as a step limit, a token budget or an abort.

The model is stateless. It keeps nothing between calls, so every step resends the full history: the user message, every earlier answer, every tool call and every tool result. That resend is how the model sees what its tools returned.

![The agent loop. A user message starts it. The server calls the model with the history and the tools. If the reply has tool calls, the server runs them, appends the results to the history and calls the model again. The loop exits when a reply has no tool calls or a stop condition is met.](diagrams/agent-loop.png)

## The loop written by hand

The whole mechanism fits in a few lines. `callModel` and `runTool` are invented here. They stand for a provider API call and a tool dispatcher.

```ts
const history: Message[] = [{ role: "user", content: request }];

for (let step = 0; step < MAX_STEPS; step++) {
  const reply = await callModel({ history, tools });
  history.push(reply.message);

  if (reply.toolCalls.length === 0) break;
  if (reply.finishReason !== "stop" && reply.finishReason !== "tool-calls") break;

  for (const call of reply.toolCalls) {
    const output = await runTool(call.name, call.input);
    history.push({ role: "tool", toolCallId: call.id, output });
  }
}
```

Three lines carry the design. The `for` bound is the step limit. The first `break` is the normal exit, and it tests for tool calls. The second `break` refuses to run tool calls from a reply that the provider cut short.

## Finish reasons and when to continue

Every model response says why the model stopped. The AI SDK normalizes the provider's value into its `FinishReason` type: `stop` when the model finished on its own, `tool-calls` when it asked for tools, `length` when it hit the output token limit, `content-filter` when a filter cut it, plus `error`, `interrupted` and `other`.

The decision to take another step rests on whether the reply contains tool calls. The finish reason string is not the test. The installed `ai` package, version 7.0.173, works this way. Its check for another step looks at the tool calls in the last step, and the finish reason only decides whether those tools may run.

A tool call cut off by the length limit has broken JSON in its arguments, and it must never run. The SDK executes tools only when the finish reason is `stop` or `tool-calls`, so a step that ends on `length` or `content-filter` runs none of its tool calls. Separately, a tool call whose input fails to parse or to match the tool's schema never reaches `execute`. The SDK records a tool error for it instead.

A step limit is always needed. Nothing forces a model to stop asking for tools, and each step is a paid model call over a history that keeps growing.

## The same loop with `generateText`

The AI SDK runs this loop inside `generateText` and `streamText`. The step limit becomes `stopWhen`:

```ts
import { generateText, isStepCount, tool } from "ai";
import { z } from "zod";

const result = await generateText({
  model: "anthropic/claude-sonnet-5.5",
  instructions: "You are a coding assistant.",
  prompt: request,
  tools: {
    readFile: tool({
      description: "Read a file from the workspace",
      inputSchema: z.object({ path: z.string() }),
      execute: async ({ path }) => fs.readFile(path, "utf8"),
    }),
  },
  stopWhen: isStepCount(10),
});
```

`stopWhen` takes one stop condition or an array, and the loop stops when any of them returns `true`. A stop condition is a function of the completed steps. The package ships three: `isStepCount(n)`, `hasToolCall(...names)` and `isLoopFinished()`, which never fires. In v7 the step helper is `isStepCount`. Earlier versions called it `stepCountIs`, and the installed package still exports that name as an alias. Before `stopWhen` existed, the option was `maxSteps`.

For `generateText` and `streamText` the default is `isStepCount(1)`. The model is called once, its tool calls run, and no second call happens. A loop needs an explicit `stopWhen`. A second hook, `prepareStep`, can change the model, the tools or the messages before each step.

## The same loop with `ToolLoopAgent`

`ToolLoopAgent` puts the same settings into an object that is built once and called per request:

```ts
import { ToolLoopAgent } from "ai";

const agent = new ToolLoopAgent({
  model: "anthropic/claude-sonnet-5.5",
  instructions: "You are a coding assistant.",
  tools: { readFile },
});

const result = await agent.generate({ prompt: request });
```

Its default stop condition is `isStepCount(20)`. The loop also stops when a tool call needs approval or when the model calls a tool that has no `execute` function. When the default limit ends a loop that could have continued, the SDK logs a warning.

This repo builds its agent in [`createChatAgent`](../apps/server/src/infrastructure/ai/agent.ts). It does not set `stopWhen`, so every turn runs under the default limit of 20 steps. The agent exists once, but the model, the reasoning effort and the permission mode change per request. Those three values arrive as call options. `callOptionsSchema` validates them with Zod, and `prepareCall` turns them into settings for the call. It swaps the model, sets `reasoning` from the effort, and builds the `toolApproval` map from the permission mode.

The hand-written loop above is not hard, and I have written it before. I chose to rely on the SDK for it and write the code in this repo for what surrounds the loop. [ADR 0004](adr/0004-toolloopagent-as-the-abstraction-level.md) records that decision.

## What the abstraction leaves to this project

`ToolLoopAgent` runs one turn in memory and returns. The rest of the system is code in this repo.

- Permissions. The SDK stops the loop when a tool call needs approval, but it does not decide which calls need it. [`requiresApproval`](../apps/server/src/domain/permissions.ts) decides that from the permission mode, and `prepareCall` passes the result to the agent. [Tools and permissions](tools-and-permissions.md) covers the rules.
- Persistence. The agent keeps no history between requests. [`chat-turns.ts`](../apps/server/src/application/chat-turns.ts) loads the chat from SQLite, applies the incoming action, hands the messages to the agent, and saves the response when the stream ends.
- The stream to the browser. `createAgentUIStream` turns the agent's steps into a UI message stream. The server merges usage metadata and the chat title into it and sends it as server-sent events. [Streaming](streaming.md) follows a turn through that path.
- Resuming. An approval request ends the run. The user's answer arrives later as a new request, and the agent starts again from the saved history. A dropped connection is a different problem. [`ChatRuns`](../apps/server/src/application/chat-runs.ts) records each run's chunks so a browser can reconnect to a run that is still going, as described in [resumable chat streams](resumable-chat-streams.html).
