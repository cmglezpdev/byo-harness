# Tools and permissions

A model cannot run anything. It can only ask for a tool to run, and another program decides whether to honor the request, runs the tool and reports back. This document covers that program in this project. It explains the tool contract, who runs a call, how the permission mode decides whether a call runs or waits, and the two requests a call takes when it waits. The chunks that carry this over the wire are in [streaming](streaming.md).

## A tool is a schema and a function

Every tool implements `Tool` in [`domain/tool.ts`](../apps/server/src/domain/tool.ts). It has a `name`, a `description`, a Zod `inputSchema`, a `readOnly` flag, an optional `review` and an `execute` function. The name, the description and the JSON Schema built from `inputSchema` go to the model with every request. The `execute` function never leaves the server.

```ts
import { readdir } from "node:fs/promises";
import { z } from "zod";
import { defineTool } from "../../domain/tool.ts";

export const listDirTool = defineTool({
  name: "list_dir",
  description: "List the entries of a directory.",
  inputSchema: z.object({
    path: z.string().describe("Directory to list."),
  }),
  readOnly: true,
  execute: async ({ path }) => ({ content: (await readdir(path)).join("\n"), isError: false }),
});
```

The real tools are in [`infrastructure/tools/`](../apps/server/src/infrastructure/tools/). `system_time` and `read_file` are read-only. `bash` and `write_file` are not, and `write_file` is the only one with a `review`.

## The model asks and the server runs

A model response can contain tool calls, each with a tool name, a call ID and JSON input. Someone then has to validate that input, call `execute`, and send the result back under the same call ID in the format the provider expects. Then the model is called again with the longer history. [How the agent loop works](how-the-agent-loop-works.md) covers that cycle.

Here the AI SDK's `ToolLoopAgent` runs it inside the server process. `toToolSet` in [`agent.ts`](../apps/server/src/infrastructure/ai/agent.ts) hands the SDK each tool's description, schema and an `execute` wrapper. Input that fails the schema never reaches `execute`, and the model gets the validation error instead. The tools return `{ content, isError }`, which the SDK sends to the model as a JSON result. A tool that throws produces an error result with the message.

## Three permission modes

The permission mode decides whether a call runs at once or waits for a person. [`requiresApproval`](../apps/server/src/domain/permissions.ts) is the whole rule:

| Mode | Read-only tool (`read_file`, `system_time`) | Writing tool (`bash`, `write_file`) |
| --- | --- | --- |
| `supervised` | asks | asks |
| `read-only` | runs | asks |
| `full-access` | runs | runs |

The `readOnly` flag describes the tool, not the call. A command can do anything, so `bash` is not read-only, and in `read-only` mode `ls` asks just as `rm` does.

The browser picks the mode, keeps it in local storage, starts at `supervised`, and sends `permissionMode` with every turn request. The server validates it and passes it to the agent as a call option. `prepareCall` then builds the SDK's `toolApproval` map for that request. A tool that may run gets `undefined`, which the SDK treats as `not-applicable`. A tool that must ask gets `"user-approval"`, or a function when it has a `review`. [ADR 0005](adr/0005-permission-modes-enforced-on-the-server.md) records why the server decides and not the browser.

## The approval round trip

A call that needs approval takes two requests to `POST /api/chat`. The server keeps nothing in memory between them.

![Sequence between browser, server and model for one write_file call in supervised mode. The first request ends with an approval request. The user approves, and a second request runs the tool and sends its result to the model.](diagrams/tool-approval-flow.png)

1. The model returns a tool call. The SDK resolves its approval status, and on `"user-approval"` it emits an approval request with an approval ID instead of running the tool.
2. The loop continues only when every tool call of the step has a result or a denial. This call has neither, so the run ends. The tool part stays in `approval-requested`, and the server saves the message to SQLite.
3. [`tool-call.tsx`](../apps/web/src/components/tool-call.tsx) renders the part as a card with **Approve** and **Deny**.
4. A click calls `addToolApprovalResponse` from `useChat`, which moves the part to `approval-responded` in the browser. [`App.tsx`](../apps/web/src/App.tsx) sets `sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses`, so `useChat` sends the next request once every approval in the last message has an answer.
5. `toChatAction` in [`chat-transport.ts`](../apps/web/src/api/chat-transport.ts) turns the answered parts into a `tool-approvals` action, one `{ approvalId, approved }` per approval. The history stays on the server ([ADR 0006](adr/0006-server-owns-the-history-client-sends-actions.md)).
6. `answerApprovals` in [`chat-action.ts`](../apps/server/src/domain/chat-action.ts) checks the action against the stored history. Every pending approval must be answered exactly once, and no answer may name an approval that is not pending. It moves those parts to `approval-responded` and saves the message.
7. A new run starts from that history. The SDK finds the answers, validates the input again and evaluates the approval rule again with this request's mode. Only an automatic denial could override the user's answer here. Then it runs the approved tools and calls the model with their results.

When the model calls several tools in one step, the ones that may run do run in that step, and only the others wait. The model never sees the approval itself. The SDK strips approval requests and responses from the prompt, so the model sees its tool call followed by a result.

## The tool part states

Each tool call is one part of the assistant message. Its `state` follows the SDK's `UIToolInvocation` type.

![State machine of a tool part. input-streaming leads to input-available. Without approval the tool runs and the part ends in output-available or output-error. With approval it goes through approval-requested and approval-responded, then to output-available, output-error or output-denied.](diagrams/tool-call-states.png)

`approval-requested` is the only state in which a run ends with the call unfinished. `output-available` means the tool returned, not that it succeeded. `bash` returns `isError: true` when a command fails, and [`tool-state.ts`](../apps/web/src/lib/tool-state.ts) shows that part as failed although its state is `output-available`.

## What a denial looks like to the model

On a denial the SDK runs nothing. It moves the part to `output-denied`, adds a tool result with the output `{ type: "execution-denied", reason }`, and calls the model again as after any other result.

The reason comes from the approval answer. The request schema accepts one and `answerApprovals` stores it, but the card sends only the ID and the answer, so today the model gets a denial with no reason. The instructions say nothing about denials either, so the model may call the same tool again, and that call asks again.

## The review hook

For `write_file` the plain card would show a path and the whole new content, which hides what changes. A tool can define `review(input)` to give the user something better to judge.

For such a tool, `toolApproval` registers a function that calls `review`, serializes the result to JSON and returns `{ type: "user-approval", reason }`. The SDK attaches the reason to the approval request, and the browser reads it as `part.approval.requestReason`. `write_file` puts a structured diff there, with a SHA-256 hash of the file the diff was built from. When the approved call runs, `execute` gets the review back from the history and refuses to write if the file no longer has that hash. [ADR 0009](adr/0009-file-writes-approved-by-reviewed-diff.md) records the decision and its limits.
