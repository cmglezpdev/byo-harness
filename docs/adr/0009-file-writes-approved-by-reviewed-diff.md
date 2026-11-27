# 9. File writes are approved against a reviewed diff

- Status: accepted
- Date: 2026-11-23

## Context

`write_file` takes a path and the full new content. Its approval card used to show that input as it was, so for an existing file the user saw the whole new file and had to work out what changed. Nothing tied the approval to the file on disk either. If the file changed between the card and the click, the write replaced it anyway.

## Decision

A tool can define `review(input)` in the [`Tool`](../../apps/server/src/domain/tool.ts) contract. When the call needs approval, the review travels with the approval request, and `execute` gets it back when the approved call runs. [`write_file`](../../apps/server/src/infrastructure/tools/write-file.ts) uses it this way:

1. `review` reads the current file and builds a structured diff to the proposed content, with three lines of context. It also hashes the current bytes with SHA-256, or uses `null` when the file does not exist.
2. `toolApproval` in [`agent.ts`](../../apps/server/src/infrastructure/ai/agent.ts) serializes the review to JSON and returns `{ type: "user-approval", reason }`. The SDK puts the reason on the approval request, and the browser reads it as `part.approval.requestReason`.
3. [`file-diff-view.tsx`](../../apps/web/src/components/file-diff-view.tsx) renders the hunks, and [`file-diff.ts`](../../apps/web/src/lib/file-diff.ts) highlights changed words inside replaced lines. **Approve** is disabled unless the review is a diff.
4. When the approved call runs, `approvedReview` finds the approval request for this call ID in the model messages and parses its reason. `execute` hashes the file again and throws if the hash differs.

When the SDK continues after the answer, it evaluates the approval rule again. The function sees the existing request and returns plain `"user-approval"`, so the diff is not built twice.

## Why

The commit says what the change does: `write_file` shows "a structured diff" and "refuses stale previews". Together they mean the user approves the change they saw. The diff shows what the write changes. The hash makes sure that change still applies to the file on disk. A file that changed after the preview is not overwritten blindly. The write fails, and the model gets an error telling it to request the write again.

## Alternatives I considered

Approving on the raw input, path and full content, with no diff. It needs no extra code, and `bash` still works this way. For a file write it hides the change inside the content and gives `execute` nothing to compare the disk against.

Computing the diff in the browser. The browser has the proposed content but not the file, so it would need another endpoint to read it, at a different moment from the server's check at write time. The browser does compute the word highlights, from hunks the server built.

## Consequences

The review rides in the SDK's approval `reason`, a string meant for a readable explanation. JSON there is a workaround tied to the SDK's approval shape. Reading it back also depends on the history layout, with the answers in the last tool message and the request in the last assistant message. A change to either in the SDK breaks the check.

`full-access` asks for nothing, so there is no review. `approvedReview` is `undefined`, the `approvedReview !== undefined` branch is skipped, and the tool writes with no diff and no hash check. If the mode moves to `full-access` while a diff waits, the review is still in the history and the check still runs.

A binary file is never diffed. The card shows it as empty before the write, titled "Replace binary file with text", and the hash still protects it. A missing file gets a diff against empty content and a `null` hash, so a file that appears before the approval makes the write fail. When `review` cannot read the target, a directory for example, it returns an `unavailable` message. The card disables **Approve**, and `execute` refuses any review that is not a diff.

The hash check and the write are two separate file operations. A change between them goes undetected.

The review is stored with the message in SQLite, next to the full content in the tool input. The SDK strips approval requests from the prompt, so the diff never reaches the model.
